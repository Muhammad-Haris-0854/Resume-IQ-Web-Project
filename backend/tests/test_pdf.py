from __future__ import annotations

import fitz

from app.services.builder import content_from_extracted, render_html
from app.services.normalizer import normalise
from app.services.pdf import render_pdf
from tests.conftest import RESUME_TEXT

TEMPLATE = {"layout": {"accent": "#4338ca", "font": "Inter"}}


def _content():
    content = content_from_extracted(normalise(RESUME_TEXT))
    content["full_name"] = "Muhammad Haris"
    return content


def test_pdf_contains_name_and_skills():
    pdf = render_pdf(_content(), TEMPLATE)
    assert pdf.startswith(b"%PDF")
    document = fitz.open(stream=pdf, filetype="pdf")
    text = "\n".join(page.get_text() for page in document)
    document.close()
    assert "Muhammad Haris" in text
    assert "React" in text
    assert "Experience" in text


def test_html_render_escapes_untrusted_content():
    content = _content()
    content["summary"] = "<script>alert('xss')</script>"
    html = render_html(content, TEMPLATE)
    assert "<script>" not in html
    assert "&lt;script&gt;" in html


def test_pdf_export_has_no_blank_pages():
    pdf = render_pdf(_content(), TEMPLATE)
    document = fitz.open(stream=pdf, filetype="pdf")
    assert document.page_count >= 1
    assert document[0].get_text().strip()
    document.close()


def test_pdf_escapes_xml_special_characters():
    content = _content()
    content["full_name"] = "Ali & Co <Lead>"
    content["headline"] = "R&D <Systems> & Platform"
    content["summary"] = "Built APIs with <10ms p95 & >99.9% uptime."
    content["skills"] = ["C# & .NET", "React <18>"]
    content["experience"] = [
        {
            "title": "Lead & Architect",
            "company": "AT&T <Labs>",
            "location": "Karachi & Remote",
            "start_date": "2022",
            "end_date": "Present",
            "bullets": ["Reduced latency <5ms & improved throughput >2x."],
        }
    ]
    content["projects"] = [
        {
            "name": "A & B <Tool>",
            "description": "Fast <parser> & exporter",
            "link": "https://example.com?a=1&b=2",
            "technologies": ["Python & FastAPI"],
        }
    ]
    content["custom_sections"] = {"Awards & Honors": ["1st place <Hackathon> & Demo"]}
    content["section_order"].append("Awards & Honors")

    pdf = render_pdf(content, TEMPLATE)
    assert pdf.startswith(b"%PDF")
    document = fitz.open(stream=pdf, filetype="pdf")
    text = "\n".join(page.get_text() for page in document)
    document.close()
    assert "Ali & Co <Lead>" in text
    assert "C# & .NET" in text


def test_html_render_sanitizes_unsafe_layout_values():
    html = render_html(_content(), {"layout": {"accent": "red;}</style><script>", "font": "Arial;}"}})
    assert "<script>" not in html
    assert "#1e293b" in html
