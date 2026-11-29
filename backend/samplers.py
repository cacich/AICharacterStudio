"""把 A1111／Civitai 風格的採樣器名稱換成 ComfyUI 的 sampler_name 與 scheduler。

例：「Euler beta」→ ("euler", "beta")、「DPM++ 2M Karras」→ ("dpmpp_2m", "karras")、
「Euler a」→ ("euler_ancestral", "")。已經是 ComfyUI 名稱的（如 "er_sde"）維持原樣。
"""
import re

# 排程器：A1111 會把它接在採樣器名稱後面
SCHEDULERS = {
    "simple": "simple",
    "sgm uniform": "sgm_uniform",
    "karras": "karras",
    "exponential": "exponential",
    "ddim uniform": "ddim_uniform",
    "beta": "beta",
    "normal": "normal",
    "linear quadratic": "linear_quadratic",
    "kl optimal": "kl_optimal",
}
SAMPLERS = {
    "euler a": "euler_ancestral",
    "euler ancestral": "euler_ancestral",
    "euler cfg++": "euler_cfg_pp",
    "euler a cfg++": "euler_ancestral_cfg_pp",
    "dpm++ 2m": "dpmpp_2m",
    "dpm++ 2m sde": "dpmpp_2m_sde",
    "dpm++ 2m sde gpu": "dpmpp_2m_sde_gpu",
    "dpm++ sde": "dpmpp_sde",
    "dpm++ 2s a": "dpmpp_2s_ancestral",
    "dpm++ 3m sde": "dpmpp_3m_sde",
    "dpm2": "dpm_2",
    "dpm2 a": "dpm_2_ancestral",
    "dpm fast": "dpm_fast",
    "dpm adaptive": "dpm_adaptive",
    "unipc": "uni_pc",
    "er sde": "er_sde",
    "res multistep": "res_multistep",
}


def _scheduler(value):
    key = re.sub(r"[\s_]+", " ", str(value or "").strip().lower())
    return SCHEDULERS.get(key, key.replace(" ", "_"))


def split_sampler(sampler, scheduler=""):
    """回傳 (sampler_name, scheduler)；排程器無法判斷時回傳空字串。"""
    name = str(sampler or "").strip()
    chosen = str(scheduler or "").strip()
    if "/" in name:
        # 介面顯示用的「euler / beta」
        name, extra = (part.strip() for part in name.split("/", 1))
        chosen = chosen or extra
    low = re.sub(r"\s+", " ", name.lower())
    if " " in low:
        for words in sorted(SCHEDULERS, key=len, reverse=True):
            if low.endswith(" " + words):
                low = low[: -len(words) - 1].strip()
                chosen = chosen or words
                break
    if low in SAMPLERS:
        low = SAMPLERS[low]
    elif " " in low or "+" in low or "-" in low:
        low = re.sub(r"[\s-]+", "_", low.replace("++", "pp"))
        if low.endswith("_a"):
            low = low[:-2] + "_ancestral"
    return low, _scheduler(chosen) if chosen else ""
