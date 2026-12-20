#!/usr/bin/env python3
"""Generate frame-by-frame stickman sprite sheets for the Phaser rebuild.

Output:
  public/sprites/sheet0..4.png   1440x2700 (8 cols x 15 rows of 180px frames)
  public/sprites/manifest.json   frame layout + animation map (-> anims.ts)

Rows (one animation each,8 frames):
  0 idle   1 walk   2 run    3 punch  4 heavy  5 kick   6 jump   7 air-attack
  8 guard  9 hit   10 knockback 11 fall 12 get-up 13 victory 14 defeat
KO = row 11 frames 2..7 (6-frame collapse).

Every fighter (5 sheets) shares the pose data; only the glow colour changes.
Bodies are black like the reference; glow = headband + eyes + hand wraps.
"""
import json
import math
import os

from PIL import Image, ImageDraw

FRAME = 180
COLS, ROWS = 8, 15
SUPER = 4                      # supersample factor for smooth lines
GROUND = 166                   # foot line inside the frame

BODY = (22, 22, 22, 255)
BACK = (22, 22, 22, 205)       # back limbs drawn slightly transparent, behind

FIGHTERS = [
    {"id": "hero",      "glow": "#ff6a00"},
    {"id": "shadow",    "glow": "#7c3aed"},
    {"id": "cyber",     "glow": "#06b6d4"},
    {"id": "fire",      "glow": "#ef4444"},
    {"id": "lightning", "glow": "#eab308"},
]


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (255,)


# ---------------------------------------------------------------- poses ----
# P(...) builds a pose dict. Arm/leg angles: degrees from straight-down,
# positive = forward (toward the facing direction, +x). Second value = extra
# bend at elbow/knee (positive bends backward for legs, inward for arms).
def P(lean=0, crouch=0, air=0, rot=0, af=(18, 30), ab=(-18, 30),
      lf=(6, 8), lb=(-6, 8), head=0):
    return dict(lean=lean, crouch=crouch, air=air, rot=rot,
                af=af, ab=ab, lf=lf, lb=lb, head=head)


def idle_frames():
    out = []
    for i in range(8):
        b = math.sin(i / 8 * math.tau)
        out.append(P(lean=1 + b, crouch=1 + b,
                     af=(14 + 4 * b, 34), ab=(-14 - 4 * b, 34),
                     lf=(7, 8), lb=(-7, 8), head=-b))
    return out


def walk_frames():
    out = []
    for i in range(8):
        t = i / 8 * math.tau
        swing = math.sin(t)                 # front leg swing
        out.append(P(lean=6,
                     crouch=abs(math.cos(t)) * 3,
                     af=(18 - 30 * swing, 30), ab=(-18 + 30 * swing, 30),
                     lf=(32 * swing + 6, 10 + 14 * max(0, swing)),
                     lb=(-32 * swing - 6, 10 + 14 * max(0, -swing))))
    return out


def run_frames():
    out = []
    for i in range(8):
        t = i / 8 * math.tau
        swing = math.sin(t)
        out.append(P(lean=16,
                     crouch=abs(math.cos(t)) * 4 + 2,
                     af=(45 - 55 * swing, 75), ab=(-40 + 55 * swing, 75),
                     lf=(52 * swing + 14, 18 + 30 * max(0, swing)),
                     lb=(-52 * swing - 14, 18 + 30 * max(0, -swing))))
    return out


def punch_frames():
    # windup -> extend (straight arm at shoulder height) -> retract
    key = [
        P(lean=-4, af=(-25, 55), ab=(10, 60), lf=(10, 8), lb=(-14, 8)),
        P(lean=-2, af=(-15, 50), ab=(15, 55), lf=(10, 8), lb=(-14, 8)),
        P(lean=8, af=(78, 8), ab=(-30, 55), lf=(18, 6), lb=(-18, 10)),
        P(lean=12, af=(88, 0), ab=(-34, 58), lf=(22, 4), lb=(-20, 12)),
        P(lean=12, af=(88, 0), ab=(-34, 58), lf=(22, 4), lb=(-20, 12)),
        P(lean=8, af=(70, 14), ab=(-28, 54), lf=(18, 6), lb=(-18, 10)),
        P(lean=2, af=(35, 30), ab=(-20, 48), lf=(12, 8), lb=(-14, 8)),
        P(lean=0, af=(16, 34), ab=(-16, 44), lf=(8, 8), lb=(-8, 8)),
    ]
    return key


def heavy_frames():
    # overhead smash: big windup, both fists crash down-forward
    key = [
        P(lean=-10, crouch=3, af=(-70, 30), ab=(-55, 35), lf=(14, 10), lb=(-16, 10)),
        P(lean=-6, crouch=4, af=(-85, 20), ab=(-70, 25), lf=(16, 10), lb=(-18, 10)),
        P(lean=4, crouch=2, af=(-40, 10), ab=(-30, 15), lf=(16, 8), lb=(-18, 10)),
        P(lean=16, crouch=6, af=(70, 4), ab=(55, 8), lf=(24, 4), lb=(-22, 14)),
        P(lean=18, crouch=7, af=(78, 0), ab=(62, 4), lf=(26, 2), lb=(-24, 16)),
        P(lean=14, crouch=6, af=(66, 8), ab=(50, 12), lf=(24, 4), lb=(-22, 14)),
        P(lean=6, crouch=4, af=(35, 22), ab=(20, 30), lf=(16, 8), lb=(-16, 10)),
        P(lean=2, crouch=2, af=(18, 32), ab=(-10, 40), lf=(10, 8), lb=(-10, 8)),
    ]
    return key


def kick_frames():
    # front snap kick, lean back for balance
    key = [
        P(lean=-6, crouch=3, af=(30, 40), ab=(-30, 40), lf=(20, 40), lb=(-8, 8)),
        P(lean=-8, crouch=4, af=(40, 45), ab=(-38, 45), lf=(45, 60), lb=(-10, 8)),
        P(lean=-12, af=(50, 50), ab=(-45, 50), lf=(85, 12), lb=(-12, 6)),
        P(lean=-14, af=(55, 52), ab=(-50, 52), lf=(95, 0), lb=(-14, 4)),
        P(lean=-14, af=(55, 52), ab=(-50, 52), lf=(95, 0), lb=(-14, 4)),
        P(lean=-10, af=(48, 48), ab=(-44, 48), lf=(75, 20), lb=(-12, 6)),
        P(lean=-4, crouch=3, af=(32, 42), ab=(-32, 42), lf=(40, 50), lb=(-8, 8)),
        P(lean=0, crouch=2, af=(18, 34), ab=(-18, 34), lf=(12, 16), lb=(-8, 8)),
    ]
    return key


def jump_frames():
    # crouch -> launch -> tuck -> apex spread -> extend for landing
    key = [
        P(crouch=10, lean=8, af=(30, 50), ab=(-30, 50), lf=(30, 55), lb=(-30, 55)),
        P(crouch=12, lean=12, af=(45, 60), ab=(-45, 60), lf=(42, 70), lb=(-38, 65)),
        P(air=40, lean=8, af=(60, 70), ab=(-55, 70), lf=(55, 85), lb=(-30, 50)),
        P(air=72, lean=4, af=(75, 80), ab=(-70, 80), lf=(70, 95), lb=(-45, 60)),
        P(air=78, lean=2, af=(80, 84), ab=(-75, 84), lf=(60, 100), lb=(-55, 70)),
        P(air=60, lean=4, af=(70, 76), ab=(-66, 76), lf=(48, 80), lb=(-48, 60)),
        P(air=28, lean=8, af=(50, 62), ab=(-48, 62), lf=(36, 60), lb=(-36, 46)),
        P(crouch=8, lean=8, af=(32, 48), ab=(-32, 48), lf=(28, 46), lb=(-28, 46)),
    ]
    return key


def air_frames():
    # jump kick / air attack: one leg thrusts forward-down, arms swing
    key = [
        P(air=50, lean=6, af=(60, 70), ab=(-60, 70), lf=(50, 80), lb=(-40, 55)),
        P(air=70, lean=10, af=(70, 76), ab=(-66, 76), lf=(70, 60), lb=(-50, 55)),
        P(air=78, lean=16, af=(78, 80), ab=(-70, 80), lf=(95, 14), lb=(-55, 60)),
        P(air=74, lean=18, af=(82, 82), ab=(-72, 82), lf=(104, 0), lb=(-58, 64)),
        P(air=66, lean=18, af=(82, 82), ab=(-72, 82), lf=(100, 6), lb=(-56, 62)),
        P(air=54, lean=14, af=(76, 80), ab=(-68, 80), lf=(84, 30), lb=(-50, 58)),
        P(air=36, lean=10, af=(64, 74), ab=(-60, 74), lf=(60, 55), lb=(-42, 52)),
        P(air=16, lean=8, af=(48, 64), ab=(-46, 64), lf=(40, 60), lb=(-34, 48)),
    ]
    return key


def guard_frames():
    out = []
    for i in range(8):
        b = math.sin(i / 8 * math.tau) * 2
        out.append(P(lean=6, crouch=7 + b,
                     af=(64, 84), ab=(48, 78),
                     lf=(24, 30), lb=(-24, 34), head=4))
    return out


def hit_frames():
    # recoil from a blow: head snaps back, arms flail
    key = [
        P(lean=-8, af=(-30, 40), ab=(-45, 45), lf=(12, 8), lb=(-18, 10), head=-6),
        P(lean=-18, crouch=3, af=(-48, 50), ab=(-62, 55), lf=(16, 10), lb=(-26, 12), head=-12),
        P(lean=-28, crouch=5, af=(-60, 58), ab=(-74, 62), lf=(20, 14), lb=(-34, 16), head=-16),
        P(lean=-24, crouch=4, af=(-55, 55), ab=(-70, 60), lf=(18, 12), lb=(-30, 14), head=-14),
        P(lean=-16, crouch=3, af=(-44, 50), ab=(-58, 54), lf=(16, 10), lb=(-24, 12), head=-10),
        P(lean=-8, af=(-30, 44), ab=(-44, 48), lf=(12, 8), lb=(-18, 10), head=-6),
        P(lean=-2, af=(-18, 40), ab=(-30, 44), lf=(10, 8), lb=(-12, 8), head=-2),
        P(lean=0, af=(14, 34), ab=(-14, 34), lf=(8, 8), lb=(-8, 8)),
    ]
    return key


def knockback_frames():
    # strong launch: body sails back, lands, staggers
    key = [
        P(lean=-34, air=8, af=(-65, 55), ab=(-80, 60), lf=(34, 30), lb=(-44, 40), head=-16),
        P(lean=-40, air=18, af=(-75, 60), ab=(-88, 64), lf=(48, 46), lb=(-56, 52), head=-20),
        P(lean=-44, air=14, af=(-80, 62), ab=(-92, 66), lf=(56, 56), lb=(-60, 58), head=-22),
        P(lean=-38, crouch=6, af=(-70, 58), ab=(-84, 62), lf=(44, 40), lb=(-52, 46), head=-16),
        P(lean=-26, crouch=9, af=(-55, 54), ab=(-68, 58), lf=(34, 32), lb=(-42, 38), head=-10),
        P(lean=-14, crouch=7, af=(-38, 48), ab=(-50, 52), lf=(24, 24), lb=(-30, 28), head=-6),
        P(lean=-4, crouch=4, af=(-20, 42), ab=(-32, 46), lf=(16, 16), lb=(-20, 18)),
        P(lean=0, crouch=2, af=(12, 36), ab=(-16, 38), lf=(10, 10), lb=(-12, 10)),
    ]
    return key


def fall_frames():
    # knocked down: rotate flat onto the back
    key = [
        P(lean=-24, crouch=6, af=(-55, 55), ab=(-70, 60), lf=(30, 30), lb=(-38, 36), head=-12),
        P(lean=-40, crouch=12, rot=18, af=(-70, 60), ab=(-84, 64), lf=(46, 44), lb=(-52, 50), head=-18),
        P(crouch=16, rot=44, af=(-80, 64), ab=(-92, 66), lf=(58, 60), lb=(-58, 58), head=-22),
        P(crouch=18, rot=70, af=(-86, 66), ab=(-96, 68), lf=(64, 70), lb=(-62, 64), head=-24),
        P(crouch=20, rot=88, af=(-90, 68), ab=(-98, 70), lf=(66, 76), lb=(-64, 68), head=-26),
        P(crouch=20, rot=90, af=(-90, 68), ab=(-98, 70), lf=(64, 78), lb=(-62, 70), head=-26),
        P(crouch=20, rot=90, af=(-88, 70), ab=(-96, 72), lf=(60, 80), lb=(-58, 72), head=-24),
        P(crouch=20, rot=90, af=(-88, 70), ab=(-96, 72), lf=(60, 80), lb=(-58, 72), head=-24),
    ]
    return key


def getup_frames():
    # reverse of the fall: roll up to a crouch, then stand
    key = [
        P(crouch=20, rot=90, af=(-88, 70), ab=(-96, 72), lf=(60, 80), lb=(-58, 72), head=-24),
        P(crouch=20, rot=74, af=(-84, 66), ab=(-92, 68), lf=(56, 70), lb=(-54, 62), head=-20),
        P(crouch=18, rot=50, af=(-74, 62), ab=(-84, 64), lf=(48, 56), lb=(-48, 52), head=-14),
        P(crouch=16, rot=26, af=(-60, 58), ab=(-70, 60), lf=(38, 44), lb=(-40, 42), head=-8),
        P(crouch=14, rot=8, af=(-40, 54), ab=(-52, 56), lf=(30, 40), lb=(-32, 36), head=-4),
        P(crouch=10, af=(-18, 48), ab=(-32, 50), lf=(22, 32), lb=(-24, 30)),
        P(crouch=5, af=(4, 40), ab=(-20, 44), lf=(14, 20), lb=(-16, 18)),
        P(af=(16, 34), ab=(-16, 36), lf=(8, 10), lb=(-10, 10)),
    ]
    return key


def victory_frames():
    out = []
    for i in range(8):
        b = math.sin(i / 8 * math.tau)
        out.append(P(lean=-2 + b, air=max(0, b) * 7,
                     af=(150 + 8 * b, 12), ab=(-150 - 8 * b, 12),
                     lf=(10, 6), lb=(-10, 6), head=-2))
    return out


def defeat_frames():
    # flat on the back, slack limbs (subtle settle)
    out = []
    for i in range(8):
        s = 1 if i < 2 else 0
        out.append(P(crouch=20, rot=90, air=s * 1,
                     af=(-88, 70), ab=(-96, 72),
                     lf=(58 + i, 80), lb=(-56 - i, 72), head=-24))
    return out


ANIMS = {
    "idle":       (idle_frames(),   8,  True),
    "walk":       (walk_frames(),  10,  True),
    "run":        (run_frames(),   14,  True),
    "punch":      (punch_frames(), 16, False),
    "heavy":      (heavy_frames(), 12, False),
    "kick":       (kick_frames(),  16, False),
    "jump":       (jump_frames(),  10, False),
    "air-attack": (air_frames(),   14, False),
    "guard":      (guard_frames(),   6, True),
    "hit":        (hit_frames(),   14, False),
    "knockback":  (knockback_frames(), 14, False),
    "fall":       (fall_frames(),  12, False),
    "get-up":     (getup_frames(), 12, False),
    "victory":    (victory_frames(), 8, True),
    "defeat":     (defeat_frames(),  4, False),
}


# ------------------------------------------------------------- drawing -----
def rot_pt(x, y, cx, cy, deg):
    a = math.radians(deg)
    ca, sa = math.cos(a), math.sin(a)
    dx, dy = x - cx, y - cy
    return cx + dx * ca - dy * sa, cy + dx * sa + dy * ca


def dirv(deg, facing=1):
    """Angle measured from straight-DOWN: 0=down, 90=forward, 180=up."""
    a = math.radians(deg)
    return (math.sin(a) * facing, math.cos(a))


def draw_frame(pose, glow_rgb, facing=1):
    """Render one 180x180 RGBA frame (supersampled)."""
    S = SUPER
    img = Image.new("RGBA", (FRAME * S, FRAME * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    lw = 7 * S
    gl = glow_rgb

    hip = (90 * S, (GROUND - 52 - pose["crouch"] - pose["air"]) * S)
    lean = pose["lean"]
    rot_total = -pose["rot"] * facing   # positive pose rot = fall onto the back

    def maybe_rot(p):
        if pose["rot"]:
            return rot_pt(p[0], p[1], hip[0], hip[1], rot_total)
        return p

    def step(parent, deg, length):
        dx, dy = dirv(deg, facing)
        return parent[0] + dx * length * S, parent[1] + dy * length * S

    # torso: hip -> neck (up, tilted forward by lean)
    neck = step(hip, 180 - lean, 40)
    head_c = step(neck, 180 - (lean + pose["head"]), 24)
    neck, head_c = maybe_rot(neck), maybe_rot(head_c)

    def limb(parent, a1, a2, l1, l2):
        """a1 = first segment from down (+ = forward); a2 = joint flexion.
        Arms: flexion curls forearm forward (+). Legs: flexion bends shin
        backward (-), i.e. shin direction = a1 - a2."""
        j = step(parent, a1, l1)
        e = step(j, a1 + a2, l2)
        return maybe_rot(j), maybe_rot(e)

    # shoulders sit at the neck
    shF = (neck[0] + 2 * S * facing, neck[1] + 4 * S)
    shB = (neck[0] - 2 * S * facing, neck[1] + 4 * S)

    elF, hnF = limb(shF, pose["af"][0], pose["af"][1], 22, 20)
    elB, hnB = limb(shB, pose["ab"][0], pose["ab"][1], 22, 20)
    knF, ftF = limb(hip, pose["lf"][0], pose["lf"][1], 27, 27)
    knB, ftB = limb(hip, pose["lb"][0], pose["lb"][1], 27, 27)

    def line(a, b, color, width=lw):
        d.line([a, b], fill=color, width=width, joint="curve")

    def dot(p, r, color):
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=color)

    # back limbs
    line(hip, knB, BACK, int(lw * 0.9))
    line(knB, ftB, BACK, int(lw * 0.9))
    line(shB, elB, BACK, int(lw * 0.9))
    line(elB, hnB, BACK, int(lw * 0.9))

    # torso + head
    line(hip, neck, BODY, int(lw * 1.2))
    # head: outline circle + glow blindfold band + eyes below it
    r = 13 * S
    d.ellipse([head_c[0] - r, head_c[1] - r, head_c[0] + r, head_c[1] + r],
              outline=BODY, width=int(lw * 0.95))
    band_y = head_c[1] - 4 * S
    d.line([(head_c[0] - r, band_y), (head_c[0] + r, band_y)],
           fill=gl, width=int(3 * S))
    # glow tail flicking behind the head
    tail_dir = -facing
    d.line([(head_c[0] + tail_dir * r, band_y),
            (head_c[0] + tail_dir * (r + 9 * S), band_y - 4 * S)],
           fill=gl, width=int(2.5 * S))
    dot((head_c[0] + 4 * S * facing, band_y + 6 * S), 2 * S, gl)
    dot((head_c[0] + 9 * S * facing, band_y + 6 * S), 2 * S, gl)

    # front limbs
    line(hip, knF, BODY)
    line(knF, ftF, BODY)
    line(shF, elF, BODY)
    line(elF, hnF, BODY)
    # glow hand wraps
    dot(hnF, 4 * S, gl)
    dot(hnB, 3 * S, gl)

    return img.resize((FRAME, FRAME), Image.LANCZOS)


def build_sheet(f_idx, fighter):
    glow = hex_rgb(fighter["glow"])
    sheet = Image.new("RGBA", (FRAME * COLS, FRAME * ROWS), (0, 0, 0, 0))
    rows = list(ANIMS.items())
    for row_i, (name, (frames, _fps, _rep)) in enumerate(rows):
        for col_i in range(COLS):
            pose = frames[col_i % len(frames)]
            frame = draw_frame(pose, glow)
            sheet.paste(frame, (col_i * FRAME, row_i * FRAME), frame)
    out = os.path.join(os.path.dirname(__file__), "..", "public", "sprites")
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, f"sheet{f_idx}.png")
    sheet.save(path)
    print(f"wrote {path} ({os.path.getsize(path)//1024} KB)")


def build_manifest():
    anims = {}
    for i, (name, (frames, fps, rep)) in enumerate(ANIMS.items()):
        anims[name] = {
            "row": i, "start": 0, "frames": len(frames),
            "fps": fps, "repeat": -1 if rep else 0,
        }
    # KO = the fall collapse, frames 2..7 (6 frames)
    anims["ko"] = {
        "row": ANIMS and list(ANIMS).index("fall"), "start": 2, "frames": 6,
        "fps": 12, "repeat": 0,
    }
    manifest = {
        "frameW": FRAME, "frameH": FRAME, "cols": COLS, "rows": ROWS,
        "sheets": [
            {"file": f"sheet{i}.png", "fighter": f["id"], "glow": f["glow"]}
            for i, f in enumerate(FIGHTERS)
        ],
        "anims": anims,
    }
    out = os.path.join(os.path.dirname(__file__), "..", "public", "sprites", "manifest.json")
    with open(out, "w") as fh:
        json.dump(manifest, fh, indent=2)
    print(f"wrote {out}")


if __name__ == "__main__":
    for i, f in enumerate(FIGHTERS):
        build_sheet(i, f)
    build_manifest()
    print("done.")
