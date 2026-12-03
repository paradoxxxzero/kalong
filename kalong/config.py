import logging
import os
from argparse import REMAINDER, ArgumentParser

from . import __version__

defaults = {
    "server": False,
    "protocol": "http",
    "host": "localhost",
    "port": 59999,
    "front_host": "localhost",
    "front_port": 59999,
    "ws_host": "localhost",
    "ws_port": 59999,
    "base_path": "/",
    "log": "warn",
    "detached": False,
    "command": [],
    "inject": None,
    "break_at_start": False,
    "allowed_origin": [],
    "urlsocket": None,
}


def cast(name, value):
    default = defaults[name]
    if name == "inject":
        return int(value)
    if isinstance(default, bool):
        return value.strip().lower() in ("1", "true", "yes", "on")
    if isinstance(default, int):
        return int(value)
    if name == "allowed_origin":
        return [origin.strip() for origin in value.split(",") if origin.strip()]
    if isinstance(default, list):
        return value.split()
    return value


class Config:
    def __init__(self):
        self.__dict__.update(defaults)

    def get_parser(self):
        parser = ArgumentParser(description="Kalong cli")
        parser.add_argument(
            "--server",
            action="store_true",
            help="Launch the kalong server. This option is used by kalong itself",
        )
        parser.add_argument(
            "--protocol",
            default=self.protocol,
            help="Protocol for contacting kalong server",
        )
        parser.add_argument(
            "--host",
            default=self.host,
            help="Host of kalong server",
        )
        parser.add_argument(
            "--port",
            type=int,
            default=self.port,
            help="Port of kalong server",
        )
        parser.add_argument(
            "--front-host",
            default=None,
            help="Host of kalong frontend, defaults to host option",
        )
        parser.add_argument(
            "--front-port",
            type=int,
            default=None,
            help="Port of kalong frontend, defaults to port option",
        )
        parser.add_argument(
            "--ws-host",
            default=None,
            help="Host of kalong websocket server, defaults to host option",
        )
        parser.add_argument(
            "--ws-port",
            type=int,
            default=None,
            help="Port of kalong websocket server, defaults to port option",
        )
        parser.add_argument(
            "--log",
            choices=["critical", "error", "warning", "info", "debug"],
            default=self.log,
            help="Kalong verbosity",
        )
        parser.add_argument(
            "--detached",
            action="store_true",
            help="Server won't exit in this mode after last client disconnect",
        )
        parser.add_argument(
            "--inject",
            type=int,
            help="Pid of a running process in which a debugger will be "
            "injected with gdb. This needs a working gdb and ptrace enabled",
        )
        parser.add_argument(
            "--break-at-start",
            action="store_true",
            help="Break at the start of the python file",
        )
        parser.add_argument(
            "--base-path",
            type=str,
            default=self.base_path,
            help="Base path of the frontend url (for use with a proxy for instance)",
        )
        parser.add_argument(
            "--urlsocket",
            type=str,
            default=self.urlsocket,
            help="Path of the socket into which to feed the url for docker browser opening",
        )
        parser.add_argument(
            "--allowed-origin",
            action="append",
            default=None,
            help="Additional browser origin (host:port) allowed to connect to the "
            "websocket, for use behind a proxy. Can be repeated",
        )
        parser.add_argument(
            "--version",
            action="version",
            version=f"kalong {__version__}",
        )
        parser.add_argument(
            "command",
            nargs=REMAINDER,
            help="A python file to trace with kalong and its arguments or "
            "nothing to launch a shell instead",
        )
        return parser

    def parse_args(self):
        args = self.get_parser().parse_args()
        args.allowed_origin = args.allowed_origin or list(self.allowed_origin)
        # Unless explicitly given (cli or env), front and ws follow host and port
        for side in ("front", "ws"):
            for part in ("host", "port"):
                name = f"{side}_{part}"
                if getattr(args, name) is None:
                    from_env = os.getenv(f"KALONG_{name.upper()}")
                    setattr(
                        args,
                        name,
                        getattr(self, name) if from_env else getattr(args, part),
                    )
        return args

    def from_args(self):
        for name, arg in vars(self.parse_args()).items():
            setattr(self, name, arg)

    def from_env(self):
        for name, value in defaults.items():
            value = os.getenv(f"KALONG_{name.upper()}")
            if value:
                setattr(self, name, cast(name, value))

        if os.getenv("KALONG_HOST") and not os.getenv("KALONG_FRONT_HOST"):
            self.front_host = self.host
        if os.getenv("KALONG_PORT") and not os.getenv("KALONG_FRONT_PORT"):
            self.front_port = self.port
        if os.getenv("KALONG_HOST") and not os.getenv("KALONG_WS_HOST"):
            self.ws_host = self.host
        if os.getenv("KALONG_PORT") and not os.getenv("KALONG_WS_PORT"):
            self.ws_port = self.port

    def get_args_for_server(self):
        yield "--server"

        if self.detached:
            yield "--detached"

        for name, default in defaults.items():
            if name in [
                "server",
                "detached",
                "command",
                "break_at_start",
                "allowed_origin",
            ]:
                continue
            value = getattr(self, name)
            if value != default:
                pretty_name = name.replace("_", "-")
                yield f"--{pretty_name}={value}"

        for origin in self.allowed_origin:
            yield f"--allowed-origin={origin}"

    @property
    def log_level(self):
        return getattr(logging, self.log.upper())

    def __str__(self):
        return str(self.__dict__)
