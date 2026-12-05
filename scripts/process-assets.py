"""
美工素材去背与对齐管线脚本 (scripts/process-assets.py)

功能：
1. 读取 assets/raw/<char>/*_raw.png（纯绿幕 #00FF00 背景）
2. 从图像边界执行洪泛连通绿幕识别，仅抠除外部绿幕与半透明羽化边，100% 保护人物内部白色蕾丝与高光
3. 对边缘像素执行 Green Despill，彻底消除绿色溢边
4. 以每个角色的 neutral_raw 为尺寸与中心锚点基准，将 neutral/blink/yawn/daze 统一对齐至 512x512 透明画布；
   stretch 单独保持底边对齐与水平居中；accessory (tail/halo) 居中缩放至 256x256
5. 从 whale/neutral.png 头部区域裁剪生成 64x64 托盘图标 assets/tray-icon.png
"""

from collections import deque
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "assets" / "raw"
OUT_DIR = ROOT / "assets" / "characters"
TRAY_ICON_PATH = ROOT / "assets" / "tray-icon.png"

CANVAS_SIZE = 512
BASE_BOTTOM_Y = 488
TARGET_FG_HEIGHT = 435


def remove_chroma_green(img: Image.Image) -> Image.Image:
    """外边界连通绿幕去背 + 柔边羽化 + Green Despill"""
    rgba = np.array(img.convert("RGBA"), dtype=np.float32)
    h, w, _ = rgba.shape

    r = rgba[:, :, 0]
    g = rgba[:, :, 1]
    b = rgba[:, :, 2]

    max_rb = np.maximum(r, b)
    green_excess = g - max_rb

    # 判定为“绿幕背景像素”的掩码（含抗锯齿边缘扩展）
    is_green_bg = (green_excess > 22.0) & (g > 75.0)
    # 强纯绿种子：无论是否与外边界连通（覆盖呆毛内部、发丝缝隙、星环内孔等封闭绿洞）
    is_core_green = (green_excess > 36.0) & (g > 110.0) & (g > r * 1.45) & (g > b * 1.45)

    # 从图像四边以及所有强纯绿种子洪泛标记绿幕区域
    visited = np.zeros((h, w), dtype=bool)
    q = deque()

    seed_ys, seed_xs = np.where(is_core_green)
    for y, x in zip(seed_ys.tolist(), seed_xs.tolist()):
        visited[y, x] = True
        q.append((y, x))

    for x in range(w):
        for y in (0, h - 1):
            if is_green_bg[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(1, h - 1):
        for x in (0, w - 1):
            if is_green_bg[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx]:
                if is_green_bg[ny, nx]:
                    visited[ny, nx] = True
                    q.append((ny, nx))

    alpha = np.where(visited, 0.0, 255.0)

    # 识别紧邻已抠背景的 2px 边缘过渡带进行羽化与 Despill
    edge_band = np.zeros((h, w), dtype=bool)
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
        shifted = np.roll(np.roll(visited, dy, axis=0), dx, axis=1)
        if dy == -1:
            shifted[-1, :] = False
        elif dy == 1:
            shifted[0, :] = False
        if dx == -1:
            shifted[:, -1] = False
        elif dx == 1:
            shifted[:, 0] = False
        edge_band |= (~visited) & shifted

    # 对边缘带中带有偏绿成分的像素做平滑透明衰减
    edge_green = np.clip((green_excess - 8.0) / 36.0, 0.0, 1.0)
    alpha = np.where(edge_band & (green_excess > 8.0), (1.0 - edge_green) * 255.0, alpha)

    # Green Despill: 对边缘带及其外扩 1px 压制过高的绿色通道
    near_edge = edge_band.copy()
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        shifted = np.roll(np.roll(edge_band, dy, axis=0), dx, axis=1)
        near_edge |= (~visited) & shifted

    despill_mask = near_edge & (green_excess > 4.0)
    g = np.where(despill_mask, max_rb + 2.0, g)

    out = np.stack([
        np.clip(r, 0, 255),
        np.clip(g, 0, 255),
        np.clip(b, 0, 255),
        np.clip(alpha, 0, 255),
    ], axis=-1).astype(np.uint8)
    return Image.fromarray(out, mode="RGBA")


def find_bbox(img: Image.Image, alpha_threshold: int = 16):
    arr = np.array(img)[:, :, 3]
    ys, xs = np.where(arr > alpha_threshold)
    if len(xs) == 0 or len(ys) == 0:
        return (0, 0, img.width, img.height)
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def place_using_reference_transform(img: Image.Image, ref_bbox, ref_src_size, canvas_size: int = CANVAS_SIZE) -> Image.Image:
    """使用 neutral 的基准 bbox 与缩放因子放置表情差分，确保像素级无跳变"""
    rx0, ry0, rx1, ry1 = ref_bbox
    rw = max(1, rx1 - rx0)
    rh = max(1, ry1 - ry0)
    scale_factor = canvas_size / float(CANVAS_SIZE)
    scale = min((TARGET_FG_HEIGHT * scale_factor) / rh, (420.0 * scale_factor) / rw)

    # 若差分图与 neutral 原始分辨率不同，先缩放到一致分辨率
    if img.size != ref_src_size:
        img = img.resize(ref_src_size, Image.Resampling.LANCZOS)

    new_w = max(1, int(round(img.width * scale)))
    new_h = max(1, int(round(img.height * scale)))
    scaled = img.resize((new_w, new_h), Image.Resampling.LANCZOS)

    ref_cx_scaled = ((rx0 + rx1) * 0.5) * scale
    ref_bottom_scaled = ry1 * scale

    paste_x = int(round(canvas_size * 0.5 - ref_cx_scaled))
    paste_y = int(round((BASE_BOTTOM_Y * scale_factor) - ref_bottom_scaled))

    canvas = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    canvas.alpha_composite(scaled, (paste_x, paste_y))
    return canvas


def place_stretch_aligned(img: Image.Image, neutral_canvas: Image.Image) -> Image.Image:
    """伸懒腰姿态：高度可能高出头顶，因此以自身前景宽高适配，保持底边与中轴对齐"""
    x0, y0, x1, y1 = find_bbox(img)
    fg_w = max(1, x1 - x0)
    fg_h = max(1, y1 - y0)

    # 让躯干高度略接近 neutral，高举的手允许利用上部留白
    scale = min(462.0 / fg_h, 430.0 / fg_w)
    cropped = img.crop((x0, y0, x1, y1))
    new_w = max(1, int(round(fg_w * scale)))
    new_h = max(1, int(round(fg_h * scale)))
    resized = cropped.resize((new_w, new_h), Image.Resampling.LANCZOS)

    nx0, _, nx1, ny1 = find_bbox(neutral_canvas)
    target_cx = (nx0 + nx1) * 0.5
    target_bottom = ny1

    paste_x = int(round(target_cx - new_w * 0.5))
    paste_y = int(round(target_bottom - new_h))

    canvas = Image.new("RGBA", (CANVAS_SIZE, CANVAS_SIZE), (0, 0, 0, 0))
    canvas.alpha_composite(resized, (max(0, min(CANVAS_SIZE - new_w, paste_x)), max(0, paste_y)))
    return canvas


def place_accessory(img: Image.Image, size: int = 256) -> Image.Image:
    x0, y0, x1, y1 = find_bbox(img)
    cropped = img.crop((x0, y0, x1, y1))
    fg_w, fg_h = cropped.size
    scale = min((size * 0.86) / max(1, fg_w), (size * 0.86) / max(1, fg_h))
    new_w = max(1, int(round(fg_w * scale)))
    new_h = max(1, int(round(fg_h * scale)))
    resized = cropped.resize((new_w, new_h), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(resized, ((size - new_w) // 2, (size - new_h) // 2))
    return canvas


def process_character(char_id: str, accessory_name: str):
    raw_char = RAW_DIR / char_id
    out_char = OUT_DIR / char_id
    out_char.mkdir(parents=True, exist_ok=True)

    neutral_raw_path = raw_char / "neutral_raw.png"
    if not neutral_raw_path.exists():
        print(f"[SKIP] 未找到 {neutral_raw_path}")
        return

    neutral_img = Image.open(neutral_raw_path)
    neutral_clean = remove_chroma_green(neutral_img)
    ref_bbox = find_bbox(neutral_clean)
    ref_src_size = neutral_clean.size

    neutral_final = place_using_reference_transform(neutral_clean, ref_bbox, ref_src_size)
    neutral_final.save(out_char / "neutral.png")
    print(f"[OK] {char_id}/neutral.png")

    for expr in ("blink", "yawn", "daze"):
        p = raw_char / f"{expr}_raw.png"
        if p.exists():
            cleaned = remove_chroma_green(Image.open(p))
            aligned = place_using_reference_transform(cleaned, ref_bbox, ref_src_size)
            aligned.save(out_char / f"{expr}.png")
            print(f"[OK] {char_id}/{expr}.png")

    for st_name in ("stretch", "stretch_1", "stretch_3"):
        st_path = raw_char / f"{st_name}_raw.png"
        if st_path.exists():
            cleaned = remove_chroma_green(Image.open(st_path))
            # 优先尝试与 neutral 完全同比例对齐；若高举双臂超出画布顶部再自适应缩放
            aligned_ref = place_using_reference_transform(cleaned, ref_bbox, ref_src_size)
            sx0, sy0, sx1, sy1 = find_bbox(aligned_ref)
            if sy0 >= 8:
                aligned_ref.save(out_char / f"{st_name}.png")
            else:
                aligned = place_stretch_aligned(cleaned, neutral_final)
                aligned.save(out_char / f"{st_name}.png")
            print(f"[OK] {char_id}/{st_name}.png (from {st_name}_raw)")

    wall_path = raw_char / "wall_peek_raw.png"
    if wall_path.exists():
        cleaned = remove_chroma_green(Image.open(wall_path))
        wx0, wy0, wx1, wy1 = find_bbox(cleaned)
        cropped = cleaned.crop((wx0, wy0, wx1, wy1))
        fg_w, fg_h = cropped.size
        scale = min((CANVAS_SIZE * 0.94) / max(1, fg_w), (CANVAS_SIZE * 0.88) / max(1, fg_h))
        nw = max(1, int(round(fg_w * scale)))
        nh = max(1, int(round(fg_h * scale)))
        resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
        wall_canvas = Image.new("RGBA", (CANVAS_SIZE, CANVAS_SIZE), (0, 0, 0, 0))
        # 主体右边界严格贴齐 x = 512（左侧屏边渲染时可直接水平镜像贴齐 x = 0）
        wall_canvas.alpha_composite(resized, (CANVAS_SIZE - nw, (CANVAS_SIZE - nh) // 2))
        wall_canvas.save(out_char / "wall_peek.png")
        print(f"[OK] {char_id}/wall_peek.png bbox=({CANVAS_SIZE - nw},{(CANVAS_SIZE - nh) // 2},{CANVAS_SIZE},{(CANVAS_SIZE - nh) // 2 + nh})")

    lifted_path = raw_char / "lifted_raw.png"
    if lifted_path.exists():
        cleaned = remove_chroma_green(Image.open(lifted_path))
        lifted_final = place_accessory(cleaned, CANVAS_SIZE)
        lifted_final.save(out_char / "lifted.png")
        lx0, ly0, lx1, ly1 = find_bbox(lifted_final)
        print(f"[OK] {char_id}/lifted.png bbox=({lx0},{ly0},{lx1},{ly1})")

    for hand_name in ("hand_type", "hand_mouse"):
        hand_path = raw_char / f"{hand_name}_raw.png"
        if hand_path.exists():
            cleaned = remove_chroma_green(Image.open(hand_path))
            hand_final = place_accessory(cleaned, 256)
            hand_final.save(out_char / f"{hand_name}.png")
            hx0, hy0, hx1, hy1 = find_bbox(hand_final)
            print(f"[OK] {char_id}/{hand_name}.png bbox=({hx0},{hy0},{hx1},{hy1})")

    acc_path = raw_char / f"{accessory_name}_raw.png"
    if acc_path.exists():
        cleaned = remove_chroma_green(Image.open(acc_path))
        acc_final = place_accessory(cleaned, 256)
        acc_final.save(out_char / f"{accessory_name}.png")
        print(f"[OK] {char_id}/{accessory_name}.png")


def build_tray_icon():
    whale_neutral = OUT_DIR / "whale" / "neutral.png"
    if not whale_neutral.exists():
        print("[SKIP] 尚未生成 whale/neutral.png，跳过托盘与桌面图标")
        return
    img = Image.open(whale_neutral)
    x0, y0, x1, y1 = find_bbox(img)
    w = x1 - x0
    h = y1 - y0
    # 截取偏上方的 Q 版萌脸区域作为托盘与 .exe 应用图标
    side = int(min(w, h) * 0.72)
    cx = (x0 + x1) // 2
    crop_x0 = max(0, cx - side // 2)
    crop_y0 = max(0, y0 + int(h * 0.06))
    crop_x1 = min(img.width, crop_x0 + side)
    crop_y1 = min(img.height, crop_y0 + side)
    head_crop = img.crop((crop_x0, crop_y0, crop_x1, crop_y1))

    head_crop.resize((64, 64), Image.Resampling.LANCZOS).save(TRAY_ICON_PATH)
    print(f"[OK] {TRAY_ICON_PATH}")

    ico_path = ROOT / "assets" / "app-icon.ico"
    head_crop.resize((256, 256), Image.Resampling.LANCZOS).save(
        ico_path,
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    )
    print(f"[OK] {ico_path}")


def _build_bangs_mask(arr: np.ndarray, char_id: str) -> np.ndarray:
    """提取角色额前刘海掩码（严格排除深色上眼眶与瞳孔，只保留真正亮发丝/蓝发丝）"""
    r = arr[:, :, 0].astype(np.float32)
    b = arr[:, :, 2].astype(np.float32)
    a = arr[:, :, 3].astype(np.float32)
    h, w = r.shape
    yy, xx = np.mgrid[0:h, 0:w]

    # 眼眶核心区：绝不允许眼皮/睫毛/瞳孔被保护成刘海
    in_l_eye = (((xx - 213) / 33.0) ** 2 + ((yy - 237) / 26.0) ** 2) <= 1.0
    in_r_eye = (((xx - 291) / 33.0) ** 2 + ((yy - 237) / 26.0) ** 2) <= 1.0
    in_eyes = in_l_eye | in_r_eye

    if char_id == "starlight":
        is_silver_hair = (a > 200) & (r >= 175.0) & (b >= 188.0) & ((r - b) <= 8.0) & (~in_eyes)
        center_bangs = (xx >= 237) & (xx <= 265) & (yy >= 185) & (yy <= 250) & (b >= 180.0) & ((r - b) <= 12.0)
        raw_mask = is_silver_hair | center_bangs
    else:
        is_blue_hair = (a > 200) & ((b - r) > 22.0) & (yy < 252) & (~in_eyes)
        center_bangs = (xx >= 237) & (xx <= 265) & (yy >= 185) & (yy <= 250) & ((b - r) > 16.0)
        raw_mask = is_blue_hair | center_bangs

    mask_img = Image.fromarray((raw_mask.astype(np.float32) * 255).astype(np.uint8), mode="L").filter(ImageFilter.GaussianBlur(0.8))
    return np.array(mask_img, dtype=np.float32) / 255.0


def _sample_skin_color(arr: np.ndarray) -> np.ndarray:
    """自动采样角色鼻梁正中（x=246..256, y=252..261）最真实的干净肤色"""
    patch = arr[252:261, 246:256, :3]
    r = patch[:, :, 0]
    b = patch[:, :, 2]
    skin_pixels = patch[(r > 220) & ((r - b) > 12)]
    if len(skin_pixels) > 0:
        return np.median(skin_pixels, axis=0)
    return np.array([254.0, 226.0, 220.0], dtype=np.float32)


def _erase_face_features(neutral_arr: np.ndarray, char_id: str) -> np.ndarray:
    """利用周围真实皮肤光影进行邻域扩散修复，彻底无缝擦除原有眼睛、双眼皮与嘴巴"""
    base = neutral_arr.copy()
    h, w, _ = base.shape
    yy, xx = np.mgrid[0:h, 0:w]

    # 精确识别需要擦除的五官轮廓（包含双眼皮弧线与嘴唇）
    erase_l = (((xx - 213) / 33.0) ** 2 + ((yy - 237) / 26.0) ** 2) <= 1.0
    erase_r = (((xx - 291) / 33.0) ** 2 + ((yy - 237) / 26.0) ** 2) <= 1.0
    erase_m = (((xx - 251) / 22.0) ** 2 + ((yy - 270) / 15.0) ** 2) <= 1.0
    roi = erase_l | erase_r | erase_m

    hair_mask = _build_bangs_mask(neutral_arr, char_id)
    r, g, b = base[:, :, 0], base[:, :, 1], base[:, :, 2]

    # 只有原图中满足暖调皮肤且非头发、非过亮眼白、非深色笔画的像素作为可信皮肤边界
    lum = (r + g + b) / 3.0
    is_trusted_skin = (
        (base[:, :, 3] > 200)
        & ((r - b) >= 15.0)
        & (r >= 216.0)
        & (lum >= 194.0)
        & (lum <= 246.0)
        & (hair_mask < 0.25)
    )

    # 待修复空洞：ROI 内部且不是头发的非可信皮肤区
    hole_raw = roi & (~is_trusted_skin) & (hair_mask < 0.4)
    hole_img = Image.fromarray((hole_raw.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(5))
    hole = (np.array(hole_img) > 128) & (hair_mask < 0.4)

    # 在脸部小窗内做多轮邻域扩散填充，无缝延续真实肤色光影与腮红
    y0, y1, x0, x1 = 200, 305, 168, 338
    patch = base[y0:y1, x0:x1, :3].copy()
    h_patch = hole[y0:y1, x0:x1]
    known = (~h_patch) & (base[y0:y1, x0:x1, 3] > 200) & (hair_mask[y0:y1, x0:x1] < 0.3)

    fallback_skin = _sample_skin_color(base)
    work = patch.copy()
    work[h_patch] = fallback_skin

    for _ in range(90):
        up = np.roll(work, -1, axis=0)
        down = np.roll(work, 1, axis=0)
        left = np.roll(work, -1, axis=1)
        right = np.roll(work, 1, axis=1)
        avg = 0.25 * (up + down + left + right)
        work[h_patch] = avg[h_patch]
        work[known] = patch[known]

    # 对修复区域做 1px 轻柔羽化融合边界
    blurred = np.array(
        Image.fromarray(np.clip(work, 0, 255).astype(np.uint8), mode="RGB").filter(ImageFilter.GaussianBlur(1.0)),
        dtype=np.float32
    )
    blend_mask = Image.fromarray((h_patch.astype(np.uint8) * 255), mode="L").filter(ImageFilter.GaussianBlur(1.5))
    bm = (np.array(blend_mask, dtype=np.float32) / 255.0)[:, :, None]
    work = work * (1.0 - bm * 0.35) + blurred * (bm * 0.35)

    out = base.copy()
    out[y0:y1, x0:x1, :3] = work
    return out


def synthesize_starlight_expressions():
    """基于鲸鱼娘 blink/yawn 的五官变化，在洁净星光娘脸底图上精准迁移生成 starlight/blink 与 yawn"""
    wb = np.array(Image.open(OUT_DIR / "whale" / "blink.png").convert("RGBA"), dtype=np.float32)
    wy = np.array(Image.open(OUT_DIR / "whale" / "yawn.png").convert("RGBA"), dtype=np.float32)
    sn = np.array(Image.open(OUT_DIR / "starlight" / "neutral.png").convert("RGBA"), dtype=np.float32)

    sn_clean = _erase_face_features(sn, "starlight")
    hair_protect = _build_bangs_mask(sn, "starlight")

    whale_skin = _sample_skin_color(wb)
    star_skin = _sample_skin_color(sn)
    skin_offset = star_skin - whale_skin

    whale_blue_hair = (wb[:, :, 2] - wb[:, :, 0] > 18.0) & (wb[:, :, 0] < 185.0)

    h, w, _ = sn.shape
    yy, xx = np.mgrid[0:h, 0:w]
    eye_l = (((xx - 213) / 31.0) ** 2 + ((yy - 241) / 20.0) ** 2) <= 1.0
    eye_r = (((xx - 290) / 31.0) ** 2 + ((yy - 241) / 20.0) ** 2) <= 1.0
    mouth = (((xx - 251) / 21.0) ** 2 + ((yy - 273) / 14.0) ** 2) <= 1.0
    face_roi = (eye_l | eye_r | mouth).astype(np.float32)
    face_roi = np.where(whale_blue_hair, 0.0, face_roi)

    roi_blur = Image.fromarray((face_roi * 255).astype(np.uint8), mode="L").filter(ImageFilter.GaussianBlur(3.5))
    blend = (np.array(roi_blur, dtype=np.float32) / 255.0) * (1.0 - hair_protect)
    b3 = blend[:, :, None]

    for expr_name, src_arr in (("blink", wb), ("yawn", wy)):
        # 仅在明亮皮肤区做色调校准，保持深色眼睫毛浓郁度
        src_lum = src_arr[:, :, :3].mean(axis=2, keepdims=True)
        tone_weight = np.clip((src_lum - 140.0) / 90.0, 0.0, 1.0)
        matched_src = np.clip(src_arr[:, :, :3] + skin_offset * tone_weight, 0.0, 255.0)

        out = sn_clean.copy()
        out[:, :, :3] = sn_clean[:, :, :3] * (1.0 - b3) + matched_src * b3
        out[:, :, 3] = sn[:, :, 3]
        Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), mode="RGBA").save(OUT_DIR / "starlight" / f"{expr_name}.png")
        print(f"[OK] starlight/{expr_name}.png (synthesized)")


def synthesize_daze_expressions():
    """为鲸鱼娘与星光娘合成可爱发呆表情 (daze.png)：半睁懒洋洋放空大眼 + 呆萌小嘴"""
    for char_id in ("whale", "starlight"):
        neutral_img = Image.open(OUT_DIR / char_id / "neutral.png").convert("RGBA")
        n_arr = np.array(neutral_img, dtype=np.float32)
        cleaned_arr = _erase_face_features(n_arr, char_id)
        cleaned = Image.fromarray(np.clip(cleaned_arr, 0, 255).astype(np.uint8), mode="RGBA")

        scale = 4
        overlay = Image.new("RGBA", (CANVAS_SIZE * scale, CANVAS_SIZE * scale), (0, 0, 0, 0))
        draw = ImageDraw.Draw(overlay)

        line_color = (56, 46, 78, 255)
        iris_dark = (52, 102, 188, 255) if char_id == "whale" else (96, 86, 184, 255)
        iris_light = (130, 198, 250, 255) if char_id == "whale" else (184, 168, 252, 255)
        eye_centers = [(213, 244), (291, 244)]

        for ex, ey in eye_centers:
            cx, cy = ex * scale, ey * scale
            # 微微放空的平直细眉
            draw.line([cx - 9 * scale, cy - 15 * scale, cx + 9 * scale, cy - 14 * scale],
                      fill=line_color, width=int(2.0 * scale))

            # 半睁放空眼白
            draw.chord([cx - 17 * scale, cy - 11 * scale, cx + 17 * scale, cy + 16 * scale],
                       start=0, end=180, fill=(252, 252, 255, 255))
            # 懒洋洋上眼皮微垂弧线
            draw.line([cx - 19 * scale, cy - 1 * scale, cx + 19 * scale, cy - 1 * scale],
                      fill=line_color, width=int(3.6 * scale))
            draw.line([cx + (17 if ex > 250 else -17) * scale, cy - 1 * scale,
                       cx + (22 if ex > 250 else -22) * scale, cy - 5 * scale],
                      fill=line_color, width=int(2.6 * scale))

            # 半圆形柔和大瞳孔
            draw.chord([cx - 10 * scale, cy - 1 * scale, cx + 10 * scale, cy + 14 * scale],
                       start=0, end=180, fill=iris_dark)
            draw.chord([cx - 7.5 * scale, cy + 2 * scale, cx + 7.5 * scale, cy + 12.5 * scale],
                       start=0, end=180, fill=iris_light)
            draw.ellipse([cx - 5.5 * scale, cy + 1.5 * scale, cx - 1.5 * scale, cy + 5.5 * scale],
                         fill=(255, 255, 255, 245))
            draw.ellipse([cx + 2.5 * scale, cy + 5.0 * scale, cx + 5.0 * scale, cy + 7.5 * scale],
                         fill=(255, 255, 255, 210))
            draw.arc([cx - 16 * scale, cy - 10 * scale, cx + 16 * scale, cy + 15 * scale],
                     start=25, end=155, fill=(110, 94, 120, 175), width=int(1.6 * scale))

        # 呆萌小 'o' 嘴
        mx, my = 252 * scale, 272 * scale
        draw.ellipse([mx - 3.6 * scale, my - 3.2 * scale, mx + 3.6 * scale, my + 3.6 * scale],
                     fill=(238, 138, 145, 255), outline=(120, 62, 72, 255), width=int(1.6 * scale))

        overlay_small = overlay.resize((CANVAS_SIZE, CANVAS_SIZE), Image.Resampling.LANCZOS)
        composed = cleaned.copy()
        composed.alpha_composite(overlay_small)

        comp_arr = np.array(composed, dtype=np.float32)
        hair_mask = _build_bangs_mask(n_arr, char_id)[:, :, None]
        final_arr = comp_arr * (1.0 - hair_mask) + n_arr * hair_mask
        Image.fromarray(np.clip(final_arr, 0, 255).astype(np.uint8), mode="RGBA").save(OUT_DIR / char_id / "daze.png")
        print(f"[OK] {char_id}/daze.png (synthesized)")


def _remove_side_arm(arr: np.ndarray, char_id: str, side: str) -> np.ndarray:
    """精确移除单侧垂臂（深色袖管、白蕾丝袖口与肉色垂手），并用同侧真实发丝纹理自然填充"""
    out = arr.copy()
    h, w, _ = out.shape
    yy, xx = np.mgrid[0:h, 0:w]

    r = out[:, :, 0].astype(np.float32)
    g = out[:, :, 1].astype(np.float32)
    b = out[:, :, 2].astype(np.float32)
    a = out[:, :, 3].astype(np.float32)

    # 精确躯干/腰带/A字裙斜外缘曲线（紧贴白胸衣蕾丝与腰带外缘，把肩下垂袖彻底擦净）
    t_waist = np.clip((yy - 318.0) / (368.0 - 318.0), 0.0, 1.0)
    t_hip = np.clip((yy - 368.0) / (415.0 - 368.0), 0.0, 1.0)
    left_torso = np.where(yy <= 368, 198.0 + 7.0 * t_waist, 205.0 - 25.0 * t_hip)
    right_torso = np.where(yy <= 368, 304.0 - 7.0 * t_waist, 297.0 + 24.0 * t_hip)

    t_skirt = np.clip((yy - 415.0) / (488.0 - 415.0), 0.0, 1.0)
    left_skirt = 180.0 - 52.0 * t_skirt
    right_skirt = 321.0 + 52.0 * t_skirt

    left_body = np.where(yy <= 415, left_torso, left_skirt)
    right_body = np.where(yy <= 415, right_torso, right_skirt)

    if side == "left":
        in_arm_zone = (yy >= 318) & (yy <= 475) & (xx < left_body) & (xx >= 88)
    else:
        in_arm_zone = (yy >= 318) & (yy <= 475) & (xx > right_body) & (xx <= 426)

    # 精准判定：长卷发 vs 深色袖管/肉色小手/外侧白袖口
    if char_id == "whale":
        is_hair = (b > 132.0) & ((b - r) > 26.0) & (g > 72.0)
        is_dark_sleeve = (r < 92.0) & (g < 95.0) & (b < 138.0)
    else:
        is_hair = (b >= 145.0) & (r >= 112.0) & ((r - b) < 20.0)
        is_dark_sleeve = (r < 115.0) & (g < 105.0) & (b < 148.0)

    is_skin_hand = (r > 190.0) & ((r - b) >= 16.0)
    if side == "left":
        is_white_cuff = (r > 200.0) & (g > 200.0) & (b > 200.0) & (yy >= 388) & (yy <= 435) & (xx < 166)
    else:
        is_white_cuff = (r > 200.0) & (g > 200.0) & (b > 200.0) & (yy >= 388) & (yy <= 435) & (xx > 346)

    arm_core = in_arm_zone & (a > 24) & (~is_hair) & (is_dark_sleeve | is_skin_hand | is_white_cuff)

    # 稍微膨胀吃掉袖子外侧黑色描边，严守身体外缘线
    arm_img = Image.fromarray((arm_core.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(5))
    arm_mask = (np.array(arm_img) > 128) & in_arm_zone

    work = out.astype(np.float32)
    hair_valid = (a > 210) & is_hair & (~arm_mask)

    # 顺着 y=316 上方真实发丝瀑布般向下逐行延展，保留纵向发绺纹理且绝无横向条纹
    for y in range(316, 482):
        mask_row = arm_mask[y]
        if not mask_row.any():
            continue
        xs_m = np.where(mask_row)[0]

        if side == "left":
            hair_xs = np.where(hair_valid[y] & (xx[y] < 190))[0]
        else:
            hair_xs = np.where(hair_valid[y] & (xx[y] > 322))[0]

        has_hair_support = len(hair_xs) >= 4
        for x in xs_m:
            if y > 425 and (not has_hair_support or (x < hair_xs.min() - 2 if side == "left" else x > hair_xs.max() + 2)):
                work[y, x, 3] = 0.0
                continue

            src_y = y - 1
            c_sum = np.zeros(3, dtype=np.float32)
            w_sum = 0.0
            for dx, wt in ((-1, 0.22), (0, 0.56), (1, 0.22)):
                sx = np.clip(x + dx, 0, w - 1)
                if work[src_y, sx, 3] > 180 and (not arm_mask[src_y, sx] or src_y >= 316):
                    c_sum += work[src_y, sx, :3] * wt
                    w_sum += wt

            if w_sum > 0:
                flow_color = c_sum / w_sum
                if has_hair_support:
                    ref_x = hair_xs[-1] if side == "left" else hair_xs[0]
                    ref_color = out[y, ref_x, :3].astype(np.float32)
                    flow_color = flow_color * 0.90 + ref_color * 0.10
                work[y, x, :3] = flow_color
                work[y, x, 3] = 255.0
            elif has_hair_support:
                ref_x = hair_xs[-1] if side == "left" else hair_xs[0]
                work[y, x, :3] = out[y, ref_x, :3]
                work[y, x, 3] = 255.0
            else:
                work[y, x, 3] = 0.0

    # 用柔和羽化边界融合回原图，保持顺滑无硬线
    mask_blur = Image.fromarray((arm_mask.astype(np.uint8) * 255), mode="L").filter(ImageFilter.GaussianBlur(1.5))
    bm = (np.array(mask_blur, dtype=np.float32) / 255.0)[:, :, None]
    blended = out.astype(np.float32) * (1.0 - bm) + work * bm

    return np.clip(blended, 0, 255).astype(np.uint8)


def _keep_largest_component(alpha_mask: np.ndarray) -> np.ndarray:
    """BFS 连通域过滤，仅保留最大主体，彻底清除袖边悬浮发丝与杂点"""
    h, w = alpha_mask.shape
    visited = np.zeros((h, w), dtype=bool)
    best_pixels = []

    ys_fg, xs_fg = np.where(alpha_mask)
    if len(xs_fg) == 0:
        return alpha_mask

    for sy, sx in zip(ys_fg.tolist(), xs_fg.tolist()):
        if visited[sy, sx]:
            continue
        comp = []
        q = deque([(sy, sx)])
        visited[sy, sx] = True
        while q:
            cy, cx = q.popleft()
            comp.append((cy, cx))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if dy == 0 and dx == 0:
                        continue
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and alpha_mask[ny, nx]:
                        visited[ny, nx] = True
                        q.append((ny, nx))
        if len(comp) > len(best_pixels):
            best_pixels = comp

    keep = np.zeros((h, w), dtype=bool)
    if best_pixels:
        ys_k, xs_k = zip(*best_pixels)
        keep[np.array(ys_k), np.array(xs_k)] = True
    return keep


def _extract_forearm_from_hi_res(hi_res_rgba: Image.Image, char_id: str, side: str) -> tuple[Image.Image, dict]:
    """从 1024x1024 对齐原画中精准提取单只前臂（深色收口袖+金十字边+多层白蕾丝+五指小手）"""
    # 512x512 对齐坐标系下的精准前臂多边形顶点，放大 2x 映射到 1024x1024
    if side == "left":
        poly_512 = [
            (164, 353), (146, 370), (128, 392), (125, 412),
            (116, 422), (118, 433), (103, 456), (105, 469),
            (118, 469), (126, 467), (140, 467), (144, 452),
            (147, 442), (149, 433), (158, 426), (165, 408),
            (170, 386), (180, 370), (188, 356)
        ]
    else:
        poly_512 = [
            (324, 356), (332, 372), (341, 389), (347, 409),
            (353, 427), (363, 435), (364, 445), (370, 466),
            (385, 467), (398, 469), (407, 468),
            (409, 455), (387, 431), (389, 421), (387, 412),
            (384, 392), (366, 370), (348, 352)
        ]

    poly_1024 = [(x * 2, y * 2) for x, y in poly_512]
    mask_img = Image.new("L", hi_res_rgba.size, 0)
    ImageDraw.Draw(mask_img).polygon(poly_1024, fill=255)
    mask_img = mask_img.filter(ImageFilter.GaussianBlur(0.7))

    arr = np.array(hi_res_rgba, dtype=np.float32)
    m = np.array(mask_img, dtype=np.float32) / 255.0

    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    yy = np.arange(arr.shape[0])[:, None]

    # 1) 剔除长发颜色（严格保护纯白蕾丝袖口：min(r,g,b)>205 且色差小绝不删）
    is_pure_white = (np.minimum(np.minimum(r, g), b) > 202.0) & (np.abs(r - b) < 22.0)
    if char_id == "whale":
        is_bright_hair = (b > 128.0) & ((b - r) > 24.0) & (g > 70.0) & (~is_pure_white)
    else:
        is_bright_hair = (b > 152.0) & ((b - r) > 16.0) & (r < 212.0) & (~is_pure_white)
    # 剔除最底部拇指旁带进的一小块深色裙角（y > 878 内深色像素）
    is_skirt_corner = (yy > 878) & (r < 110.0) & (g < 110.0) & (b < 145.0)

    m = np.where((yy < 880) & is_bright_hair, 0.0, m)
    m = np.where(is_skirt_corner, 0.0, m)

    # 肘部接口最上端 14px 做柔和渐变过渡
    top_y = 706.0
    top_fade = np.clip((yy - top_y) / 14.0, 0.0, 1.0)
    m = m * top_fade

    arr[:, :, 3] = arr[:, :, 3] * m

    # 仅保留最大主连通组件消除所有悬浮发丝/杂点
    keep = _keep_largest_component(arr[:, :, 3] > 32)
    arr[:, :, 3] = np.where(keep, arr[:, :, 3], 0.0)

    ys_nz, xs_nz = np.where(arr[:, :, 3] > 28)
    if len(xs_nz) == 0:
        return Image.new("RGBA", (256, 256), (0, 0, 0, 0)), {}

    x0, y0, x1, y1 = int(xs_nz.min()), int(ys_nz.min()), int(xs_nz.max()) + 1, int(ys_nz.max()) + 1
    cropped = Image.fromarray(np.clip(arr[y0:y1, x0:x1], 0, 255).astype(np.uint8), mode="RGBA")

    fg_w, fg_h = cropped.size
    scale = min((256 * 0.88) / fg_w, (256 * 0.88) / fg_h)
    nw = max(1, int(round(fg_w * scale)))
    nh = max(1, int(round(fg_h * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    px = (256 - nw) // 2
    py = (256 - nh) // 2
    canvas.alpha_composite(resized, (px, py))

    c_arr = np.array(canvas)
    cy_all, cx_all = np.where(c_arr[:, :, 3] > 32)
    bbox = (int(cx_all.min()), int(cy_all.min()), int(cx_all.max()) + 1, int(cy_all.max()) + 1)

    top_band = cy_all <= (bbox[1] + int((bbox[3] - bbox[1]) * 0.14))
    bot_band = cy_all >= (bbox[3] - int((bbox[3] - bbox[1]) * 0.22))
    pivot = (round(float(cx_all[top_band].mean()), 1), round(float(cy_all[top_band].mean()), 1))
    palm = (round(float(cx_all[bot_band].mean()), 1), round(float(cy_all[bot_band].mean()), 1))

    return canvas, {"bbox": bbox, "pivot": pivot, "palm": palm}


def synthesize_armless_sprites():
    """生成无垂臂 wave.png，并基于 1024px 原画提取手部合成手部贴图与原画级高举双臂 stretch.png"""
    for char_id in ("whale", "starlight"):
        neutral_raw_path = RAW_DIR / char_id / "neutral_raw.png"
        blink_path = OUT_DIR / char_id / "blink.png"
        if not neutral_raw_path.exists() or not blink_path.exists():
            continue

        hand_type_raw_path = RAW_DIR / char_id / "hand_type_raw.png"
        hand_mouse_raw_path = RAW_DIR / char_id / "hand_mouse_raw.png"
        if hand_type_raw_path.exists() and hand_mouse_raw_path.exists():
            for h_name in ("hand_type", "hand_mouse"):
                h_arr = np.array(Image.open(OUT_DIR / char_id / f"{h_name}.png").convert("RGBA"))
                hy_all, hx_all = np.where(h_arr[:, :, 3] > 32)
                hbbox = (int(hx_all.min()), int(hy_all.min()), int(hx_all.max()) + 1, int(hy_all.max()) + 1)
                top_b = hy_all <= (hbbox[1] + int((hbbox[3] - hbbox[1]) * 0.14))
                bot_b = hy_all >= (hbbox[3] - int((hbbox[3] - hbbox[1]) * 0.25))
                hpivot = (round(float(hx_all[top_b].mean()), 1), round(float(hy_all[top_b].mean()), 1))
                hpalm = (round(float(hx_all[bot_b].mean()), 1), round(float(hy_all[bot_b].mean()), 1))
                print(f"[INFO] {char_id}/{h_name}.png (from raw) bbox={hbbox} pivot={hpivot} palm={hpalm}")
        else:
            neutral_clean_hi = remove_chroma_green(Image.open(neutral_raw_path))
            ref_bbox_hi = find_bbox(neutral_clean_hi)
            hi_aligned = place_using_reference_transform(neutral_clean_hi, ref_bbox_hi, neutral_clean_hi.size, canvas_size=1024)

            hand_type_img, info_l = _extract_forearm_from_hi_res(hi_aligned, char_id, "left")
            hand_mouse_img, info_r = _extract_forearm_from_hi_res(hi_aligned, char_id, "right")

            hand_type_img.save(OUT_DIR / char_id / "hand_type.png")
            hand_mouse_img.save(OUT_DIR / char_id / "hand_mouse.png")
            print(f"[OK] {char_id}/hand_type.png bbox={info_l.get('bbox')} pivot={info_l.get('pivot')} palm={info_l.get('palm')}")
            print(f"[OK] {char_id}/hand_mouse.png bbox={info_r.get('bbox')} pivot={info_r.get('pivot')} palm={info_r.get('palm')}")

        blink_arr = np.array(Image.open(blink_path).convert("RGBA"))
        wave_arr = _remove_side_arm(blink_arr, char_id, "right")
        Image.fromarray(wave_arr, mode="RGBA").save(OUT_DIR / char_id / "wave.png")
        print(f"[OK] {char_id}/wave.png (synthesized)")

        # 导出双侧去垂臂坐姿底图（方案 B+C：由前景一体双臂直接从肩部跨过桌沿衔接）
        for expr_name in ("neutral", "blink", "yawn", "daze"):
            expr_path = OUT_DIR / char_id / f"{expr_name}.png"
            if expr_path.exists():
                expr_arr = np.array(Image.open(expr_path).convert("RGBA"))
                no_right = _remove_side_arm(expr_arr, char_id, "right")
                armless_expr = _remove_side_arm(no_right, char_id, "left")
                Image.fromarray(armless_expr, mode="RGBA").save(OUT_DIR / char_id / f"{expr_name}_armless.png")
                print(f"[OK] {char_id}/{expr_name}_armless.png")

        stretch_raw_path = RAW_DIR / char_id / "stretch_raw.png"
        if not stretch_raw_path.exists():
            armless_arr = _remove_side_arm(wave_arr, char_id, "left")
            body_img = Image.fromarray(armless_arr, mode="RGBA")

            stretch_canvas = Image.new("RGBA", (CANVAS_SIZE, CANVAS_SIZE), (0, 0, 0, 0))

            # FLIP_TOP_BOTTOM 后袖根天然在右下/左下身体侧、手掌朝左上/右上高举；
            # 略微向外张开 (+12 / -12 度)，使金线袖管、白蕾丝袖口与五指小手完整舒展在耳饰外上方
            arm_l = hand_type_img.transpose(Image.Transpose.FLIP_TOP_BOTTOM).rotate(12, resample=Image.Resampling.BICUBIC, expand=True)
            arm_l_scaled = arm_l.resize((int(arm_l.width * 0.76), int(arm_l.height * 0.76)), Image.Resampling.LANCZOS)

            arm_r = hand_mouse_img.transpose(Image.Transpose.FLIP_TOP_BOTTOM).rotate(-12, resample=Image.Resampling.BICUBIC, expand=True)
            arm_r_scaled = arm_r.resize((int(arm_r.width * 0.76), int(arm_r.height * 0.76)), Image.Resampling.LANCZOS)

            # 贴在角色长卷发背后斜上方，手掌高举至头两侧上方完整露出不被遮挡
            stretch_canvas.alpha_composite(arm_l_scaled, (10, 88))
            stretch_canvas.alpha_composite(arm_r_scaled, (CANVAS_SIZE - 10 - arm_r_scaled.width, 88))
            stretch_canvas.alpha_composite(body_img, (0, 0))
            stretch_canvas.save(OUT_DIR / char_id / "stretch.png")
            print(f"[OK] {char_id}/stretch.png (original-art stretch composed)")


def main():
    chars = sys.argv[1:] if len(sys.argv) > 1 else ["whale", "starlight"]
    acc_map = {"whale": "tail", "starlight": "halo"}
    for c in chars:
        process_character(c, acc_map.get(c, "accessory"))
    if (OUT_DIR / "whale" / "blink.png").exists() and (OUT_DIR / "starlight" / "neutral.png").exists():
        synthesize_starlight_expressions()
    if (OUT_DIR / "whale" / "blink.png").exists() and (OUT_DIR / "starlight" / "blink.png").exists():
        synthesize_daze_expressions()
    synthesize_armless_sprites()
    build_tray_icon()


if __name__ == "__main__":
    main()
