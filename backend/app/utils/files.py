"""Upload validation. Client-declared MIME types are never trusted."""

from __future__ import annotations

import hashlib
import io
import re
import zipfile
from dataclasses import dataclass

from app.core.errors import Unprocessable

PDF_MAGIC = b"%PDF-"
ZIP_MAGIC = b"PK\x03\x04"
PDF_MIME = "application/pdf"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
MAX_FILENAME_LENGTH = 120
MAX_DOCX_ENTRIES = 500
MAX_DOCX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024
_SAFE = re.compile(r"[^A-Za-z0-9._-]+")


@dataclass(frozen=True)
class ValidatedUpload:
    data: bytes
    filename: str
    mime_type: str
    size_bytes: int
    sha256: str

    @property
    def extension(self) -> str:
        return "pdf" if self.mime_type == PDF_MIME else "docx"


def sanitize_filename(name: str) -> str:
    base = (name or "resume").replace("\\", "/").split("/")[-1].strip()
    base = _SAFE.sub("_", base).strip("._") or "resume"
    return base[:MAX_FILENAME_LENGTH]


def validate_docx_archive(data: bytes) -> None:
    """Reject malformed archives, missing document payloads, and zip bombs."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            infos = archive.infolist()
            if len(infos) > MAX_DOCX_ENTRIES:
                raise Unprocessable(
                    "This DOCX archive contains too many entries.",
                    code="DOCX_UNSAFE",
                )
            total_uncompressed = sum(max(0, info.file_size) for info in infos)
            if total_uncompressed > MAX_DOCX_UNCOMPRESSED_BYTES:
                raise Unprocessable(
                    "This DOCX archive expands beyond the allowed size limit.",
                    code="DOCX_UNSAFE",
                )
            names = {info.filename for info in infos}
            if "word/document.xml" not in names:
                raise Unprocessable(
                    "This file is a ZIP archive, not a valid DOCX document.",
                    code="DOCX_UNREADABLE",
                )
    except Unprocessable:
        raise
    except (zipfile.BadZipFile, ValueError, RuntimeError) as exc:
        raise Unprocessable("This DOCX file is corrupted or unreadable.", code="DOCX_UNREADABLE") from exc


def validate_upload(data: bytes, filename: str, max_bytes: int) -> ValidatedUpload:
    if not data:
        raise Unprocessable("The uploaded file is empty", code="EMPTY_FILE")
    if len(data) > max_bytes:
        raise Unprocessable(
            f"File is larger than {max_bytes // (1024 * 1024)} MB",
            code="FILE_TOO_LARGE",
            details={"max_bytes": max_bytes},
        )

    lower = (filename or "").lower()
    if data.startswith(PDF_MAGIC):
        if not lower.endswith(".pdf"):
            raise Unprocessable("File content is PDF but the name is not .pdf", code="MIME_MISMATCH")
        mime = PDF_MIME
    elif data.startswith(ZIP_MAGIC):
        if not lower.endswith(".docx"):
            raise Unprocessable(
                "Only DOCX documents are supported, not legacy .doc or other archives",
                code="UNSUPPORTED_FORMAT",
            )
        validate_docx_archive(data)
        mime = DOCX_MIME
    else:
        raise Unprocessable(
            "Unsupported file type. Upload a PDF or DOCX resume.",
            code="UNSUPPORTED_FORMAT",
        )

    return ValidatedUpload(
        data=data,
        filename=sanitize_filename(filename),
        mime_type=mime,
        size_bytes=len(data),
        sha256=hashlib.sha256(data).hexdigest(),
    )
