"""Tag boundaries shared by training captions and role-trigger replacement."""
import re

SEPARATOR = re.compile(r"([,，\r\n]+)")


def with_trigger(caption, trigger):
    tags = [tag.strip() for tag in SEPARATOR.split(caption)[::2]]
    return ", ".join([trigger, *(tag for tag in tags if tag and tag.casefold() != trigger.casefold())])


def replace_trigger(caption, old, new):
    if not isinstance(caption, str) or not caption or not old or not new:
        return caption
    parts = SEPARATOR.split(caption)
    for i in range(0, len(parts), 2):
        token = parts[i].strip()
        if token and token.casefold() == old.strip().casefold():
            parts[i] = parts[i].replace(token, new, 1)
    return "".join(parts)
