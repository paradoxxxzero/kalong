import asyncio
import logging
import signal
import sys
import threading
from contextlib import contextmanager

try:
    import nest_asyncio
except ImportError:
    nest_asyncio = None

from .utils import current_origin

log = logging.getLogger(__name__)


loops = {}
sigterm_state = {"depth": 0, "previous": None}


def get_loop():
    # Here we get the magic cookie of our current thread in current pid
    origin = current_origin()
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        running = False
    else:
        running = True

    if running and not nest_asyncio:
        raise ImportError(
            "If you want to use kalong in an asyncio environment "
            "or use recursive debugging please install nest_asyncio"
        )

    if origin not in loops:
        loops[origin] = asyncio.new_event_loop()

    if running:
        # We run our own loop while another one is running in this thread:
        # it is our loop that must be made reentrant.
        nest_asyncio.apply(loops[origin])
    return loops[origin]


@contextmanager
def sigterm_cancels(loop):
    """
    While kalong is paused, SIGTERM cancels the communication tasks.
    The previous handler is restored afterwards so the program stays
    terminable while it is running.
    """
    installed = False
    if (
        sys.platform != "win32"
        and threading.current_thread() is threading.main_thread()
    ):
        try:
            if not sigterm_state["depth"]:
                sigterm_state["previous"] = signal.getsignal(signal.SIGTERM)
            loop.add_signal_handler(signal.SIGTERM, stop)
            installed = True
            sigterm_state["depth"] += 1
        except (NotImplementedError, RuntimeError, ValueError):
            log.debug("Can't install SIGTERM handler", exc_info=True)
    try:
        yield
    finally:
        if installed:
            sigterm_state["depth"] -= 1
            if not sigterm_state["depth"]:
                try:
                    loop.remove_signal_handler(signal.SIGTERM)
                    previous = sigterm_state["previous"]
                    if previous is not None:
                        signal.signal(signal.SIGTERM, previous)
                except (RuntimeError, ValueError):
                    log.debug("Can't restore SIGTERM handler", exc_info=True)


def shutdown_loop(loop):
    if loop.is_closed() or loop.is_running():
        return
    try:
        tasks = asyncio.all_tasks(loop)
        for task in tasks:
            task.cancel()
        if tasks:
            loop.run_until_complete(asyncio.gather(*tasks, return_exceptions=True))
        loop.run_until_complete(loop.shutdown_asyncgens())
    except Exception:
        log.debug("Error while shutting down loop", exc_info=True)
    finally:
        loop.close()


def close_loop():
    origin = current_origin()
    try:
        loop = loops.get(origin)
        if loop:
            shutdown_loop(loop)
    finally:
        loops.pop(origin, None)


def clean_loops():
    log.info(f"Cleaning at exit {len(loops)} event loops")
    for loop in list(loops.values()):
        shutdown_loop(loop)
    loops.clear()


def stop():
    for task in asyncio.all_tasks():
        task.cancel()
