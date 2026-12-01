"""LoRA identity keys preserve directories. Display and metadata aliases may omit them."""
import ntpath
import re


def path_key(value):
    return ntpath.normcase(ntpath.normpath(str(value))).replace("\\", "/") if value else ""


def basename(value):
    return value.replace("\\", "/").rsplit("/", 1)[-1].strip()


def file_stem(value):
    return basename(value).casefold().removesuffix(".safetensors")


def plain(value):
    """去掉資料夾與檔名前的中文分類（例如「电影质感m87_lora_v1.safetensors」→「m87_lora_v1.safetensors」），小寫"""
    name = basename(value)
    return (re.sub(r"^[^\x00-\x7f]+(?=[A-Za-z0-9])", "", name) or name).casefold()
