import sys
from collections import OrderedDict
from inspect import (
    getcomments,
    getmodule,
    getmro,
    getsourcefile,
    getsourcelines,
    iscode,
    signature,
)

from itertools import islice

from .doc_lookup import get_fqn, get_online_doc


class ObjCache(object):
    """
    Keeps strong references to objects sent to the frontend so that they can
    be inspected later. It is bounded: least recently used entries are evicted.
    """

    def __init__(self, maxsize=100000):
        self.maxsize = maxsize
        self.cache = OrderedDict()

    def register(self, obj):
        ident = id(obj)
        self.cache[ident] = obj
        self.cache.move_to_end(ident)
        while len(self.cache) > self.maxsize:
            self.cache.popitem(last=False)
        return ident

    def get(self, ident):
        obj = self.cache[ident]
        self.cache.move_to_end(ident)
        return obj

    def clear(self):
        self.cache.clear()


obj_cache = ObjCache()

MAX_DEPTH = 20
MAX_ITEMS = 5000


def walk_iterable(iterable, walked, depth, container_id):
    values = [walk_obj(obj, walked, depth + 1) for obj in islice(iterable, MAX_ITEMS)]
    more = more_items(iterable)
    if more:
        values.append(
            {
                "type": "obj",
                "marker": True,
                "value": f"… {more} more items",
                "id": container_id,
            }
        )
    return values


def walk_mapping(mapping, walked, depth, container_id):
    values = [
        {
            "key": walk_obj(key, walked, depth + 1),
            "value": walk_obj(val, walked, depth + 1),
        }
        for key, val in islice(mapping.items(), MAX_ITEMS)
    ]
    more = more_items(mapping)
    if more:
        marker = {
            "type": "obj",
            "marker": True,
            "value": f"… {more} more items",
            "id": container_id,
        }
        values.append({"key": marker, "value": marker})
    return values


def more_items(container):
    return max(len(container) - MAX_ITEMS, 0)


def walk_obj(obj, walked, depth=0):
    id = obj_cache.register(obj)
    if id in walked or depth > MAX_DEPTH:
        # Don't walk circular dependencies nor too deep structures
        return {"type": "obj", "value": safe_repr(obj), "id": id}
    walked.add(id)

    if any([isinstance(obj, list), isinstance(obj, set), isinstance(obj, tuple)]):
        return {
            "type": "iterable",
            "subtype": type(obj).__name__,
            "values": walk_iterable(obj, walked, depth, id),
            "id": id,
        }
    if isinstance(obj, dict):
        return {
            "type": "mapping",
            "subtype": type(obj).__name__,
            "values": walk_mapping(obj, walked, depth, id),
            "id": id,
        }
    return {"type": "obj", "value": safe_repr(obj), "id": id}


def get_bases(cls):
    return {
        "id": obj_cache.register(cls),
        "name": cls.__name__,
        "bases": [get_bases(base) for base in cls.__bases__],
    }


def has_mixins(bases):
    return len(bases["bases"]) > 1 or any(has_mixins(base) for base in bases["bases"])


def get_infos(obj):
    infos = {}
    infos["type"] = type(obj).__name__
    cls = obj if type(obj) is type else type(obj)
    try:
        infos["signature"] = obj.__name__ + str(signature(obj))
    except Exception:
        pass

    infos["fqn"] = get_fqn(obj)
    if infos["fqn"]:
        infos["online_doc"] = get_online_doc(infos["fqn"])
    elif type(obj) is not type:
        type_fqn = get_fqn(type(obj))
        if type_fqn:
            infos["online_doc"] = get_online_doc(type_fqn)

    try:
        infos["bases"] = get_bases(cls)
        if has_mixins(infos["bases"]):
            try:
                infos["mro"] = [
                    {"id": obj_cache.register(m), "type": m.__name__}
                    for m in (getmro(cls))
                ]
            except Exception:
                pass
    except Exception:
        pass

    try:
        infos["file"] = getsourcefile(obj)
    except Exception:
        infos["file"] = ""

    try:
        srcs, lno = getsourcelines(obj)
        infos["file"] += f":{lno}"
        infos["source_size"] = len(srcs)
    except Exception:
        pass

    try:
        infos["module"] = getmodule(obj).__name__
    except Exception:
        pass

    infos["comments"] = getcomments(obj)

    infos["id"] = id(obj)

    return infos


def sync_locals(frame, f_locals):
    """
    This is a cpython hack to synchronize new locals back into
    the fast local slots.
    """
    for key, value in f_locals.items():
        frame.f_locals[key] = value

    if sys.version_info < (3, 13):
        import ctypes

        try:
            ctypes.pythonapi.PyFrame_LocalsToFast(
                ctypes.py_object(frame), ctypes.c_int(0)
            )
        except Exception:
            pass


def get_code(obj):
    if iscode(obj):
        return obj
    if hasattr(obj, "__func__"):
        obj = obj.__func__
    for attr in ["__code__", "gi_code", "ag_code", "cr_code", "f_code"]:
        if hasattr(obj, attr):
            code = getattr(obj, attr)
            if hasattr(code, "co_code"):
                return code


def safe_getattr(obj, key, default, include_exc=False):
    try:
        return getattr(obj, key)
    except Exception as e:
        if include_exc:
            return f"{default} {e.__class__.__name__}: {e}"
        return default


def safe_repr(obj, default="<unrepresentable>", include_exc=False):
    try:
        return repr(obj)
    except Exception as e:
        if include_exc:
            return f"{default} {e.__class__.__name__}: {e}"
        return default


def safe_bool(obj):
    try:
        return bool(obj)
    except Exception:
        return False
