import asyncio
import os
import subprocess
import tempfile
import edge_tts

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
OUT_DIR = os.path.join(ROOT, "public/audio/events")
os.makedirs(OUT_DIR, exist_ok=True)

CLIPS = [
    {
        "id": "preacher_1",
        "voice": "ko-KR-InJoonNeural",
        "rate": "+0%",
        "pitch": "-8Hz",
        "text": "여러분! 예수 천국, 불신 지옥! 회개하고 천국 가세요! 예수 믿으세요!",
        # Slight subway cabin echo + distance EQ
        "filter": "highpass=f=220,lowpass=f=4200,aecho=0.8:0.7:45|90:0.28|0.14,volume=0.85",
        "ring": None,
    },
    {
        "id": "preacher_2",
        "voice": "ko-KR-HyunsuMultilingualNeural",
        "rate": "-4%",
        "pitch": "-6Hz",
        "text": "승객 여러분, 오늘 하루도 감사하며 사십시다. 예수 천국! 불신 지옥!",
        "filter": "highpass=f=240,lowpass=f=4000,aecho=0.8:0.7:50|100:0.26|0.12,volume=0.82",
        "ring": None,
    },
    {
        "id": "peddler_1",
        "voice": "ko-KR-InJoonNeural",
        "rate": "+16%",
        "pitch": "+2Hz",
        "text": "자, 안녕하십니까 승객 여러분! 오늘 딱 하루만 특별 홍보 나왔습니다! 만능 주방가위, 닭뼈도 쓱싹 잘립니다! 시중가 만 원짜리 오늘 딱 삼천 원! 필요하신 분 손 드세요!",
        # Portable waist-speaker megaphonic EQ + cabin echo
        "filter": "highpass=f=340,lowpass=f=3600,acompressor=threshold=-16dB:ratio=4,aecho=0.8:0.75:38|75:0.25|0.12,volume=0.88",
        "ring": None,
    },
    {
        "id": "peddler_2",
        "voice": "ko-KR-HyunsuMultilingualNeural",
        "rate": "+14%",
        "pitch": "+1Hz",
        "text": "잠시 실례하겠습니다! 캠핑할 때, 등산할 때 꼭 필요한 초강력 LED 손전등! 건전지 포함해서 단돈 오천 원에 드립니다! 구경만 하셔도 괜찮습니다!",
        "filter": "highpass=f=320,lowpass=f=3800,acompressor=threshold=-16dB:ratio=4,aecho=0.8:0.75:40|80:0.24|0.12,volume=0.86",
        "ring": None,
    },
    {
        "id": "phone_1",
        "voice": "ko-KR-HyunsuMultilingualNeural",
        "rate": "+10%",
        "pitch": "+2Hz",
        "text": "여보세요? 어, 나 지금 이호선 타고 가고 있어! 거의 다 왔으니까 좀만 기다려! 어, 알았어 끊어!",
        "filter": "highpass=f=260,lowpass=f=4600,aecho=0.8:0.65:35:0.18,volume=0.82",
        "ring": "classic",
    },
    {
        "id": "phone_2",
        "voice": "ko-KR-SunHiNeural",
        "rate": "+10%",
        "pitch": "+1Hz",
        "text": "여보세요? 어 엄마, 나 지금 지하철이야. 소리 잘 안 들려! 응, 저녁 먹고 들어갈게, 이따 전화할게!",
        "filter": "highpass=f=260,lowpass=f=4800,aecho=0.8:0.65:35:0.18,volume=0.80",
        "ring": "chime",
    },
    {
        "id": "headway_1",
        "voice": "ko-KR-InJoonNeural",
        "rate": "-2%",
        "pitch": "-3Hz",
        "text": "안내 말씀 드리겠습니다. 앞 열차와의 안전거리 유지를 위해 잠시 서행 및 정차하오니, 승객 여러분께서는 잠시만 기다려 주시기 바랍니다. 감사합니다.",
        # Train PA intercom EQ + cabin reverb
        "filter": "highpass=f=360,lowpass=f=3400,acompressor=threshold=-18dB:ratio=4,aecho=0.8:0.75:45|90:0.25|0.12,volume=0.90",
        "ring": "pa",
    },
    {
        "id": "headway_2",
        "voice": "ko-KR-HyunsuMultilingualNeural",
        "rate": "-2%",
        "pitch": "-2Hz",
        "text": "승객 여러분께 안내 말씀 드리겠습니다. 선행 열차와의 간격 조정으로 인하여 열차가 잠시 지연되고 있습니다. 이용에 불편을 드려 대단히 죄송합니다.",
        "filter": "highpass=f=360,lowpass=f=3400,acompressor=threshold=-18dB:ratio=4,aecho=0.8:0.75:45|90:0.25|0.12,volume=0.90",
        "ring": "pa",
    },
]

def make_ringtone(kind: str, dst_wav: str):
    import math, struct, wave
    sr = 24000
    dur = 1.2 if kind == "pa" else (2.2 if kind == "classic" else 2.35)
    n = int(sr * dur)
    frames = bytearray()
    for i in range(n):
        t = i / sr
        v = 0.0
        if kind == "pa":
            # Soft two-tone Seoul Metro driver PA chime (G5 -> C5)
            if 0.05 <= t <= 0.55:
                v += 0.22 * math.sin(2 * math.pi * 783.99 * t) * math.exp(-5.0 * (t - 0.05))
            if 0.42 <= t <= 1.10:
                v += 0.24 * math.sin(2 * math.pi * 523.25 * t) * math.exp(-4.0 * (t - 0.42))
        elif kind == "classic":
            if (0.05 <= t <= 0.65) or (1.15 <= t <= 1.75):
                freq = 1440.0 if math.sin(2 * math.pi * 18 * t) > 0 else 1180.0
                v = 0.24 * math.sin(2 * math.pi * freq * t)
        else:
            notes = [
                (0.05, 0.22, 523.25), (0.22, 0.39, 659.25), (0.39, 0.56, 783.99), (0.56, 0.90, 1046.5),
                (1.15, 1.32, 523.25), (1.32, 1.49, 659.25), (1.49, 1.66, 783.99), (1.66, 2.00, 1046.5),
            ]
            for a, b, f in notes:
                if a <= t <= b:
                    v += 0.22 * math.sin(2 * math.pi * f * t) * math.exp(-4.5 * (t - a))
        s = max(-32767, min(32767, int(v * 32767)))
        frames += struct.pack("<h", s)
    with wave.open(dst_wav, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(frames)

async def synth_all():
    with tempfile.TemporaryDirectory() as tmp:
        for clip in CLIPS:
            raw_mp3 = os.path.join(tmp, f"{clip['id']}_raw.mp3")
            proc_wav = os.path.join(tmp, f"{clip['id']}_proc.wav")
            out_mp3 = os.path.join(OUT_DIR, f"{clip['id']}.mp3")

            comm = edge_tts.Communicate(
                clip["text"],
                voice=clip["voice"],
                rate=clip["rate"],
                pitch=clip["pitch"],
            )
            await comm.save(raw_mp3)

            subprocess.check_call([
                "ffmpeg", "-y", "-v", "error",
                "-i", raw_mp3,
                "-af", clip["filter"],
                "-ar", "24000", "-ac", "1",
                proc_wav,
            ])

            if clip["ring"]:
                ring_wav = os.path.join(tmp, f"{clip['id']}_ring.wav")
                make_ringtone(clip["ring"], ring_wav)
                subprocess.check_call([
                    "ffmpeg", "-y", "-v", "error",
                    "-i", ring_wav, "-i", proc_wav,
                    "-filter_complex", "[0:a][1:a]concat=n=2:v=0:a=1",
                    "-c:a", "libmp3lame", "-b:a", "96k",
                    out_mp3,
                ])
            else:
                subprocess.check_call([
                    "ffmpeg", "-y", "-v", "error",
                    "-i", proc_wav,
                    "-c:a", "libmp3lame", "-b:a", "96k",
                    out_mp3,
                ])

            dur = float(subprocess.check_output([
                "ffprobe", "-v", "error", "-show_entries", "format=duration",
                "-of", "csv=p=0", out_mp3
            ]).decode().strip())
            print(f"Generated {out_mp3} ({dur:.2f}s)")

asyncio.run(synth_all())
