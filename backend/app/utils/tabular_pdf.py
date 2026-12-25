"""
Generic Tabular PDF Export Generator — Swiss-Brutalist Landscape A4

Uses bundled static TTF fonts via pdf_theme (Bricolage Grotesque, DM Sans, JetBrains Mono)
and sharp white-boxed logo badge inside the Obsidian masthead.
"""

import io
from datetime import datetime
from typing import Iterable

from . import pdf_theme as T


def generate_tabular_pdf(
    title: str,
    headers: list[str],
    rows: Iterable[Iterable[object]],
    subtitle: str | None = None,
) -> io.BytesIO:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import inch
    from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    T.ensure_fonts()
    disp_bold = T.font_name(T.DISPLAY_BOLD)
    body_reg = T.font_name(T.BODY_REG)
    mono_reg = T.font_name(T.MONO_REG)
    mono_bold = T.font_name(T.MONO_BOLD)
    naira_reg = T.font_name(T.NAIRA_REG)

    buffer = io.BytesIO()
    page_w, page_h = landscape(A4)
    doc = SimpleDocTemplate(
        buffer,
        pagesize=landscape(A4),
        leftMargin=0.45 * inch,
        rightMargin=0.45 * inch,
        topMargin=0.48 * inch,
        bottomMargin=0.45 * inch,
        title=f"IESAUI Report - {title}",
        author=T.DEFAULT_AUTHOR,
        subject=f"IESAUI Export Report | {title}" + (f" | {subtitle}" if subtitle else ""),
        keywords=f"IESAUI, University of Ibadan, IPE, Report, {title}",
        creator=T.DEFAULT_CREATOR,
    )

    available_width = page_w - (0.9 * inch)

    # 5-segment Swiss signal bar
    seg_w = available_width / len(T.SIGNAL_SEGMENTS)
    signal_bar = Table(
        [["" for _ in T.SIGNAL_SEGMENTS]],
        colWidths=[seg_w] * len(T.SIGNAL_SEGMENTS),
        rowHeights=[5],
    )
    signal_bar.setStyle(
        TableStyle(
            [("BACKGROUND", (i, 0), (i, 0), colors.HexColor(c)) for i, c in enumerate(T.SIGNAL_SEGMENTS)]
            + [
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
            ]
        )
    )

    logo_path = T.get_logo_path()
    logo_cell = ""
    if logo_path:
        inner_logo = Image(logo_path, width=28, height=28)
        logo_box = Table([[inner_logo]], colWidths=[36], rowHeights=[36])
        logo_box.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (0, 0), colors.white),
                ("BOX", (0, 0), (0, 0), 1.2, colors.white),
                ("ALIGN", (0, 0), (0, 0), "CENTER"),
                ("VALIGN", (0, 0), (0, 0), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (0, 0), 0),
                ("RIGHTPADDING", (0, 0), (0, 0), 0),
                ("TOPPADDING", (0, 0), (0, 0), 0),
                ("BOTTOMPADDING", (0, 0), (0, 0), 0),
            ])
        )
        logo_cell = logo_box

    masthead_kicker = ParagraphStyle("MK", fontName=mono_bold, fontSize=7, leading=9.5, textColor=colors.HexColor(T.LIME))
    masthead_title = ParagraphStyle("MT", fontName=disp_bold, fontSize=18, leading=22, textColor=colors.white)
    masthead_sub = ParagraphStyle("MS", fontName=mono_reg, fontSize=7.2, leading=10, textColor=colors.HexColor("#A1A1AA"))
    masthead_brand = ParagraphStyle("MB", fontName=disp_bold, fontSize=15, leading=18, textColor=colors.white, alignment=2)

    mid_content = [
        Paragraph("iesaui® // EXPORT REPORT", masthead_kicker),
        Paragraph(str(title), masthead_title),
    ]
    if subtitle:
        mid_content.append(Paragraph(str(subtitle), masthead_sub))

    masthead = Table(
        [[logo_cell, mid_content, Paragraph(
            f"iesaui<font color='{T.CRIMSON}'>®</font><br/><font name='{mono_reg}' size='6.5' color='#A1A1AA'>{datetime.now().strftime('%d %b %Y').upper()}</font>",
            masthead_brand,
        )]],
        colWidths=[50, available_width - 170, 120],
    )
    masthead.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(T.OBSIDIAN)),
            ("LINEBELOW", (0, 0), (-1, 0), 2.0, colors.HexColor(T.CRIMSON)),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("LEFTPADDING", (0, 0), (0, 0), 12),
            ("RIGHTPADDING", (0, 0), (0, 0), 6),
            ("LEFTPADDING", (1, 0), (1, 0), 8),
            ("RIGHTPADDING", (2, 0), (2, 0), 14),
            ("TOPPADDING", (0, 0), (-1, -1), 11),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 11),
        ])
    )

    table_data: list[list[str]] = [[str(h).upper() for h in headers]]
    has_naira_cell = False
    for row in rows:
        clean_row = [str(value) if value not in (None, "") else "—" for value in row]
        if any("₦" in c for c in clean_row):
            has_naira_cell = True
        table_data.append(clean_row)

    column_count = max(len(headers), 1)
    column_width = available_width / column_count
    table = Table(table_data, repeatRows=1, colWidths=[column_width] * column_count)
    body_font = naira_reg if has_naira_cell else body_reg
    table.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(T.CHARCOAL)),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), mono_bold),
            ("FONTSIZE", (0, 0), (-1, 0), 7.0),
            ("ALIGN", (0, 0), (-1, -1), "LEFT"),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("FONTNAME", (0, 1), (-1, -1), body_font),
            ("FONTSIZE", (0, 1), (-1, -1), 7.8),
            ("TEXTCOLOR", (0, 1), (-1, -1), colors.HexColor(T.OBSIDIAN)),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F5F5F5")]),
            ("BOX", (0, 0), (-1, -1), 1.3, colors.HexColor(T.OBSIDIAN)),
            ("LINEBELOW", (0, 0), (-1, 0), 1.6, colors.HexColor(T.CRIMSON)),
            ("INNERGRID", (0, 1), (-1, -1), 0.45, colors.HexColor(T.LINE)),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("TOPPADDING", (0, 0), (-1, -1), 5.5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5.5),
        ])
    )

    footer_style = ParagraphStyle(
        "RF", fontName=mono_reg, fontSize=6.6, leading=9,
        textColor=colors.HexColor(T.MUTED), spaceBefore=10,
    )

    def _draw_watermark_page(pdf_canvas, _doc):
        # Drawn in onPageEnd with baked low-alpha PNG so it shows cleanly over solid table cells
        T.draw_watermark_logo(pdf_canvas, page_w / 2.0, page_h / 2.0 - 20, size=225, angle=0)

    doc.build(
        [
            signal_bar,
            masthead,
            Spacer(1, 10),
            table,
            Paragraph("iesaui® · DEPARTMENT OF INDUSTRIAL &amp; PRODUCTION ENGINEERING · UNIVERSITY OF IBADAN", footer_style),
        ],
        onFirstPage=_draw_watermark_page,
        onLaterPages=_draw_watermark_page,
    )
    buffer.seek(0)
    return buffer
