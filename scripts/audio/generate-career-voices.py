#!/usr/bin/env python3
"""
edge-tts + ffmpeg 기반 서울 2호선 커리어 모드 & 객실 난동/비상상황 음성 클립 생성
"""
import asyncio
import os
import subprocess
import tempfile
from pathlib import Path
import edge_tts

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "public/audio/career"
OUT_DIR.mkdir(parents=True, exist_ok=True)

INTERCOM_EQ = "highpass=f=320,lowpass=f=3200,acompressor=threshold=-16dB:ratio=3,aecho=0.7:0.6:30:0.18,volume=1.05"
PA_EQ = "highpass=f=240,lowpass=f=4500,aecho=0.8:0.7:45|85:0.22|0.10,volume=0.95"
DISPATCH_EQ = "highpass=f=380,lowpass=f=2800,acompressor=threshold=-18dB:ratio=4,volume=1.0"

CLIPS = [
    # 1. 객실 비상/난동 호출 음성 5종
    {
        "id": "inc_drunk",
        "voice": "ko-KR-InJoonNeural",
        "rate": "+8%",
        "pitch": "+2Hz",
        "text": "기관사님! 여기 3호차인데요, 술 취한 승객이 고함을 지르며 난동을 부리고 있어요! 빨리 좀 도와주세요!",
        "filter": INTERCOM_EQ,
    },
    {
        "id": "inc_fight",
        "voice": "ko-KR-SunHiNeural",
        "rate": "+10%",
        "pitch": "+4Hz",
        "text": "비상통화입니다! 4호차 출입문 앞에서 승객 두 명이 크게 다투고 있어요! 위험해 보이니 보안관 좀 불러주세요!",
        "filter": INTERCOM_EQ,
    },
    {
        "id": "inc_door",
        "voice": "ko-KR-HyunsuMultilingualNeural",
        "rate": "+4%",
        "pitch": "-2Hz",
        "text": "관제센터입니다. 2호차 출입문 비상개방 코크 이상 신호가 감지되었습니다. 즉시 40킬로 이하로 감속하고 상황을 보고하십시오.",
        "filter": DISPATCH_EQ,
    },
    {
        "id": "inc_medical",
        "voice": "ko-KR-SunHiNeural",
        "rate": "+6%",
        "pitch": "+3Hz",
        "text": "기관사님! 2호차 노약자석에 어지럼증을 호소하는 응급 환자가 발생했습니다. 다음 역에 구급대 대기 부탁드립니다!",
        "filter": INTERCOM_EQ,
    },
    {
        "id": "inc_smoke",
        "voice": "ko-KR-HyunsuMultilingualNeural",
        "rate": "+5%",
        "pitch": "-3Hz",
        "text": "관제 긴급 지령입니다. 5호차 천장 화재 감지기에서 미세 연기가 감지되었습니다. 승객 대피 안내방송을 송출하고 다음 역에 안전 정차하십시오.",
        "filter": DISPATCH_EQ,
    },
    # 2. 기관사 대응 안내방송 / 관제 응답 음성 5종
    {
        "id": "resp_security",
        "voice": "ko-KR-SunHiNeural",
        "rate": "+0%",
        "pitch": "+0Hz",
        "text": "안내 말씀드립니다. 객실 내 소란 행위가 접수되어 다음 역에 지하철 보안관이 대기 중입니다. 승객 여러분께서는 안전 거리를 유지해 주시기 바랍니다.",
        "filter": PA_EQ,
    },
    {
        "id": "resp_pa_warn",
        "voice": "ko-KR-InJoonNeural",
        "rate": "-2%",
        "pitch": "-4Hz",
        "text": "승객 여러분께 안내 말씀드립니다. 열차 내 소란 및 난동 행위는 철도안전법에 따라 엄격히 금지되어 있습니다. 즉시 중단해 주시기 바랍니다.",
        "filter": PA_EQ,
    },
    {
        "id": "resp_medical",
        "voice": "ko-KR-HyunsuMultilingualNeural",
        "rate": "+2%",
        "pitch": "-2Hz",
        "text": "관제 수신 완료. 다음 역 승강장에 119 구급대와 역무원을 즉시 배치했습니다. 급제동을 피하고 부드럽게 진입하십시오.",
        "filter": DISPATCH_EQ,
    },
    {
        "id": "resp_dispatch_ok",
        "voice": "ko-KR-HyunsuMultilingualNeural",
        "rate": "+0%",
        "pitch": "-2Hz",
        "text": "관제센터 확인했습니다. 감속 운전 및 상황 보고 양호합니다. 다음 역 정차 후 안전 점검 진행하겠습니다.",
        "filter": DISPATCH_EQ,
    },
    {
        "id": "resp_evac_pa",
        "voice": "ko-KR-SunHiNeural",
        "rate": "+2%",
        "pitch": "+0Hz",
        "text": "승객 여러분께 긴급 안내드립니다. 5호차 확인을 위해 인접 객실로 침착하게 이동해 주시기 바랍니다. 잠시 후 다음 역에 안전하게 정차하겠습니다.",
        "filter": PA_EQ,
    },
    # 3. 커리어 브리핑 & 승급 축하 음성 2종
    {
        "id": "career_start",
        "voice": "ko-KR-HyunsuMultilingualNeural",
        "rate": "+0%",
        "pitch": "-2Hz",
        "text": "서울 2호선 종합관제센터입니다. 오늘의 운행 지령을 전달했습니다. 안전 운행과 정밀 정차 부탁드립니다. 출발하십시오.",
        "filter": DISPATCH_EQ,
    },
    {
        "id": "career_promote",
        "voice": "ko-KR-SunHiNeural",
        "rate": "+0%",
        "pitch": "+2Hz",
        "text": "축하합니다! 우수한 운행 기록과 침착한 비상 대응으로 기관사 계급이 승급되었습니다. 다음 등급 운행 지령이 개방되었습니다.",
        "filter": PA_EQ,
    },
]


async def synth_one(clip: dict):
    out_mp3 = OUT_DIR / f"{clip['id']}.mp3"
    if out_mp3.exists() and out_mp3.stat().st_size > 2048:
        print(f"[SKIP] {clip['id']}")
        return
    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tmp:
        tmp_path = tmp.name
    try:
        comm = edge_tts.Communicate(
            clip["text"],
            voice=clip["voice"],
            rate=clip["rate"],
            pitch=clip["pitch"],
        )
        await comm.save(tmp_path)
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", tmp_path,
                "-af", clip["filter"],
                "-ar", "44100", "-ac", "1", "-b:a", "96k",
                str(out_mp3),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        print(f"[OK] {clip['id']} -> {out_mp3.name} ({out_mp3.stat().st_size} bytes)", flush=True)
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)


async def main():
    for clip in CLIPS:
        await synth_one(clip)


if __name__ == "__main__":
    asyncio.run(main())
