#!/usr/bin/env python3
"""
Draw Things HTTP API 기반 서울 2호선 커리어 모드 & 객실 난동/비상상황 실사 일러스트 생성
"""
import base64
import json
import sys
import urllib.request
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "public/art/incidents"
RAW_DIR = ROOT / "scripts/art/raw"
TXT2IMG_URL = "http://127.0.0.1:7860/sdapi/v1/txt2img"

ITEMS = [
    {
        "id": "incident_drunk",
        "seed": 9101,
        "width": 768,
        "height": 432,
        "prompt": "Realistic CCTV camera view inside a modern Seoul Metro Line 2 green-accent subway train car, a rowdy shouting passenger waving arms in the aisle while other commuters look alarmed and step back, bright fluorescent subway cabin lighting, stainless steel handrails, realistic Korean subway interior photography style, cinematic documentary still",
    },
    {
        "id": "incident_fight",
        "seed": 9102,
        "width": 768,
        "height": 432,
        "prompt": "Realistic interior CCTV perspective of a busy Seoul subway train cabin, two angry passengers arguing tensely near the sliding doors while commuters watch with concern, green Seoul Line 2 seat accents, stainless steel poles, crisp realistic photography, dramatic urban transit moment",
    },
    {
        "id": "incident_door",
        "seed": 9103,
        "width": 768,
        "height": 432,
        "prompt": "Close-up realistic photograph inside a Seoul subway train car of a red emergency door release cock handle and glowing amber warning lamp above sliding subway doors, commuter hand reaching near the door edge, realistic Korean metro interior lighting, sharp detail",
    },
    {
        "id": "incident_medical",
        "seed": 9104,
        "width": 768,
        "height": 432,
        "prompt": "Realistic CCTV view inside a modern Seoul subway train car, a dizzy passenger sitting on the priority seat being helped by two caring commuters while another passenger presses the red emergency intercom button on the wall, warm urgent realistic transit photography",
    },
    {
        "id": "incident_smoke",
        "seed": 9105,
        "width": 768,
        "height": 432,
        "prompt": "Realistic CCTV camera view inside a Seoul Metro subway car with light hazy white smoke drifting near the ceiling vent and flashing red ceiling fire detector indicator, passengers moving calmly toward the next car, realistic transit safety simulation photography",
    },
    {
        "id": "career_banner",
        "seed": 9106,
        "width": 1024,
        "height": 448,
        "prompt": "Realistic cinematic view from inside a modern Seoul Metro Line 2 train driver cab looking out onto an elevated green-accent railway track crossing the Han River bridge at golden sunset, glowing digital ATC speedometer dashboard, Seoul city skyline in background, ultra detailed realistic simulation photography",
    },
]


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    done, failed = 0, 0
    for item in ITEMS:
        raw_path = RAW_DIR / f"{item['id']}.png"
        webp_path = OUT_DIR / f"{item['id']}.webp"
        try:
            if not raw_path.exists() or raw_path.stat().st_size < 1024:
                payload = {
                    "prompt": item["prompt"],
                    "negative_prompt": "text, watermark, signature, logo, gore, blood, weapon, knife, cartoon, anime, deformed face, blurry",
                    "width": item["width"],
                    "height": item["height"],
                    "steps": 6,
                    "cfg_scale": 1.0,
                    "sampler_name": "UniPC Trailing",
                    "seed": item["seed"],
                }
                req = urllib.request.Request(
                    TXT2IMG_URL,
                    data=json.dumps(payload).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=240) as resp:
                    res = json.loads(resp.read().decode("utf-8"))
                raw_path.write_bytes(base64.b64decode(res["images"][0].split(",")[-1]))
                done += 1
                print(f"[GEN] {item['id']}", flush=True)
            if not webp_path.exists() or webp_path.stat().st_size < 512:
                im = Image.open(raw_path).convert("RGB")
                im.save(webp_path, "WEBP", quality=85, method=6)
                print(f"[WEBP] {item['id']} ({webp_path.stat().st_size} bytes)", flush=True)
        except Exception as e:
            failed += 1
            print(f"[ERR] {item['id']}: {e}", file=sys.stderr, flush=True)
    print(f"SUMMARY: generated={done}, failed={failed}", flush=True)
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
