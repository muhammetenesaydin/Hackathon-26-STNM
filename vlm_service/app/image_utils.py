from PIL import Image, ImageOps, UnidentifiedImageError
import io
import logging

logger = logging.getLogger("voiceguide.image")

def process_image_sync(image_bytes: bytes, max_size: tuple = (1024, 1024), quality: int = 85) -> bytes:
    """
    Synchronous image processing function intended to be run in a separate thread.
    - Applies EXIF orientation (fixes 90° rotated / mirrored iPhone captures).
    - Resizes image to save bandwidth and reduce AI latency.
    - Converts to RGB (JPEG).
    - Compresses the payload.
    """
    try:
        # Load image from bytes
        with Image.open(io.BytesIO(image_bytes)) as img:
            # iPhone/Android EXIF yönlendirme/aynalama etiketini piksellere uygula
            img = ImageOps.exif_transpose(img)
            # Drop alpha channel or other modes if converting to JPEG
            if img.mode != "RGB":
                img = img.convert("RGB")
            
            # Thumbnail maintains aspect ratio. LANCZOS is high quality downsampling.
            img.thumbnail(max_size, Image.Resampling.LANCZOS)
            
            # Save optimized JPEG to memory
            output_io = io.BytesIO()
            img.save(output_io, format="JPEG", quality=quality, optimize=True)
            return output_io.getvalue()
            
    except UnidentifiedImageError:
        logger.error("Failed to process image: Invalid or unsupported image format.")
        raise ValueError("Invalid image format.")
    except Exception as e:
        logger.error(f"Image processing error: {str(e)}")
        raise e


def sample_video_frames(video_bytes: bytes, max_frames: int = 4,
                        max_size: tuple = (768, 768), quality: int = 80) -> list:
    """Videodan eşit aralıklı JPEG kareler çıkarır (OpenCV). Model video desteklemiyorsa kullanılır."""
    import os
    import tempfile

    import cv2  # opencv-python

    fd, path = tempfile.mkstemp(suffix=".mp4")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(video_bytes)
        cap = cv2.VideoCapture(path)
        total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 0
        indices = [int(total * (i + 0.5) / max_frames) for i in range(max_frames)] if total else list(range(max_frames))
        frames = []
        for idx in indices:
            cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
            ok, frame = cap.read()
            if not ok:
                continue
            ok, buf = cv2.imencode(".jpg", frame)
            if ok:
                frames.append(process_image_sync(buf.tobytes(), max_size, quality))
        cap.release()
        return frames
    finally:
        try:
            os.remove(path)
        except OSError:
            pass
