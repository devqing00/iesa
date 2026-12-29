"""
PDF Report Generator for Paid Students — Swiss-Brutalist Landscape A4

Uses bundled static TTF fonts via pdf_theme (Bricolage Grotesque, DM Sans, JetBrains Mono,
Noto Sans native ₦ glyph) and sharp white-boxed logo badge on Obsidian #070707 masthead.
"""

from io import BytesIO
from datetime import datetime
from typing import List, Optional

from . import pdf_theme as T


class PaidStudentsReportGenerator:
    """Generate pixel-perfect Swiss-Brutalist paid students roster PDF."""

    def __init__(self):
        from reportlab.lib.pagesizes import A4, landscape
        self.pagesize = landscape(A4)
        self.width, self.height = self.pagesize

    def generate_report(
        self,
        payment_title: str,
        payment_amount: float,
        payment_category: str,
        rows: List[dict],
        generated_at: Optional[datetime] = None,
        session_name: Optional[str] = None,
    ) -> BytesIO:
        from reportlab.lib.units import inch
        from reportlab.lib import colors
        from reportlab.pdfgen import canvas

        T.ensure_fonts()
        disp_bold = T.font_name(T.DISPLAY_BOLD)
        body_reg = T.font_name(T.BODY_REG)
        body_bold = T.font_name(T.BODY_BOLD)
        mono_reg = T.font_name(T.MONO_REG)
        mono_bold = T.font_name(T.MONO_BOLD)
        naira_bold = T.font_name(T.NAIRA_BOLD)

        buffer = BytesIO()
        pdf = canvas.Canvas(buffer, pagesize=self.pagesize)
        T.set_pdf_metadata(
            pdf,
            title=f"IESAUI Paid Roster - {payment_title}",
            subject=(
                f"Paid Students Roster | {payment_title}"
                + (f" | Session {session_name}" if session_name else "")
                + f" | {len(rows)} Paid"
            ),
            keywords=", ".join(filter(None, [
                "IESAUI", "University of Ibadan", "IPE", "Treasury", "Paid Roster",
                str(payment_category or "Dues"), str(session_name or ""), str(payment_title),
            ])),
        )

        W, H = self.width, self.height
        margin = 0.48 * inch
        gen_time = generated_at or datetime.now()
        total_collected = float(payment_amount or 0) * len(rows)

        def draw_header(page_num: int = 1) -> float:
            pdf.setFillColor(colors.HexColor(T.PAPER))
            pdf.rect(0, 0, W, H, fill=True, stroke=False)

            bar_h = 6
            T.draw_signal_bar(pdf, 0, H - bar_h, W, bar_h)

            header_h = 68
            hb = H - bar_h - header_h
            pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
            pdf.rect(0, hb, W, header_h, fill=True, stroke=False)
            pdf.setFillColor(colors.HexColor(T.LIME))
            pdf.rect(0, hb, W, 2.2, fill=True, stroke=False)

            logo_size = 42
            T.draw_logo_badge(pdf, margin, hb + (header_h - logo_size) / 2.0 + 1, logo_size, pad=4, border_color=T.WHITE, border_width=1.4)
            tx = margin + logo_size + 14

            pdf.setFillColor(colors.white)
            T.draw_tracked_text(pdf, tx, hb + 35, f"Paid Roster: {str(payment_title)[:40]}", disp_bold, 19, char_space=-0.5)

            parts = [str(payment_category or "Dues").upper()]
            if session_name:
                parts.append(f"SESSION {session_name}")
            parts.append(T.fmt_currency_body(payment_amount or 0, 2))
            parts.append(f"{len(rows)} PAID")
            if total_collected > 0:
                parts.append(f"TOTAL {T.fmt_currency_body(total_collected, 2)}")
            pdf.setFillColor(colors.HexColor("#A1A1AA"))
            sub_str = "  ·  ".join(parts)
            sub_font = naira_bold if "₦" in sub_str else mono_bold
            pdf.setFont(sub_font, 7.2)
            pdf.drawString(tx, hb + 17, sub_str)

            # Right stamp
            pdf.setFillColor(colors.HexColor(T.LIME))
            T.draw_tracked_text(pdf, W - margin, hb + 37, f"PAGE {page_num}", mono_bold, 8.0, char_space=0.9, align="right")
            pdf.setFillColor(colors.HexColor("#A1A1AA"))
            T.draw_tracked_text(pdf, W - margin, hb + 20, f"GENERATED {gen_time.strftime('%d %b %Y').upper()}", mono_reg, 6.6, char_space=0.55, align="right")
            return hb - 16

        columns = [
            ("S/N", 34),
            ("STUDENT NAME", 156),
            ("MATRIC NO.", 88),
            ("LEVEL", 46),
            ("METHOD", 86),
            ("REFERENCE", 136),
            ("PAID AT", 110),
        ]
        available_w = W - 2 * margin
        scale = available_w / sum(c[1] for c in columns)
        columns = [(name, w * scale) for name, w in columns]

        row_h = 20
        header_row_h = 24

        def draw_table_header(y: float) -> float:
            x = margin
            pdf.setFillColor(colors.HexColor(T.CHARCOAL))
            pdf.rect(margin, y - header_row_h, available_w, header_row_h, fill=True, stroke=False)
            pdf.setFillColor(colors.HexColor(T.LIME))
            pdf.rect(margin, y - header_row_h, available_w, 1.8, fill=True, stroke=False)
            pdf.setFillColor(colors.white)
            for col_name, col_w in columns:
                T.draw_tracked_text(pdf, x + 6, y - header_row_h + 8.5, col_name, mono_bold, 6.8, char_space=0.65)
                x += col_w
            return y - header_row_h

        def draw_footer():
            pdf.setStrokeColor(colors.HexColor(T.OBSIDIAN))
            pdf.setLineWidth(1.0)
            pdf.line(margin, margin - 1, W - margin, margin - 1)
            pdf.setFillColor(colors.HexColor(T.MUTED))
            T.draw_tracked_text(pdf, margin, margin - 12, "iesaui® · INDUSTRIAL & PRODUCTION ENGINEERING · UNIVERSITY OF IBADAN", mono_reg, 6.2, char_space=0.5)
            T.draw_tracked_text(pdf, W - margin, margin - 12, "CONFIDENTIAL · ADMIN TREASURY COPY", mono_bold, 6.2, char_space=0.5, align="right")

        def draw_page_watermark():
            # Low-opacity seal centered behind the roster rows on every page
            T.draw_watermark_logo(pdf, W / 2.0, (margin + H - 74) / 2.0, size=230, angle=0)

        page_num = 1
        y = draw_table_header(draw_header(page_num))
        table_top_y = y + header_row_h

        for i, row in enumerate(rows):
            if y - row_h < margin + 14:
                draw_page_watermark()
                pdf.setStrokeColor(colors.HexColor(T.OBSIDIAN))
                pdf.setLineWidth(1.2)
                pdf.rect(margin, y, available_w, table_top_y - y, fill=False, stroke=True)
                draw_footer()
                pdf.showPage()
                page_num += 1
                y = draw_table_header(draw_header(page_num))
                table_top_y = y + header_row_h

            pdf.setFillColor(colors.white if i % 2 == 0 else colors.HexColor("#F5F5F5"))
            pdf.rect(margin, y - row_h, available_w, row_h, fill=True, stroke=False)
            pdf.setStrokeColor(colors.HexColor(T.SOFT_LINE))
            pdf.setLineWidth(0.5)
            pdf.line(margin, y - row_h, margin + available_w, y - row_h)

            x = margin
            cells = [
                (str(i + 1), mono_reg),
                (row.get("name") or "N/A", body_bold),
                (row.get("matricNumber") or "N/A", mono_reg),
                (row.get("level") or "N/A", mono_bold),
                (row.get("method") or "", body_reg),
                ((row.get("reference") or "")[:24], mono_reg),
                (self._format_date(row.get("paidAt")), mono_reg),
            ]
            pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
            for (_, col_w), (cell_text, cf) in zip(columns, cells):
                text = str(cell_text or "")
                max_chars = max(int(col_w / 4.4), 6)
                display = (text[:max_chars] + "...") if len(text) > max_chars else text
                pdf.setFont(cf, 7.2)
                pdf.drawString(x + 6, y - row_h + 6.5, display)
                x += col_w
            y -= row_h

        draw_page_watermark()
        pdf.setStrokeColor(colors.HexColor(T.OBSIDIAN))
        pdf.setLineWidth(1.2)
        pdf.rect(margin, y, available_w, table_top_y - y, fill=False, stroke=True)
        draw_footer()
        pdf.save()
        buffer.seek(0)
        return buffer

    @staticmethod
    def _format_date(dt) -> str:
        if dt is None:
            return "N/A"
        if isinstance(dt, str):
            try:
                dt = datetime.fromisoformat(dt.replace("Z", "+00:00"))
            except Exception:
                return dt[:19]
        if hasattr(dt, "strftime"):
            return dt.strftime("%d %b %Y %H:%M")
        return str(dt)[:19]


_generator = None


def generate_paid_students_pdf(
    payment_title: str,
    payment_amount: float,
    payment_category: str,
    rows: List[dict],
    session_name: Optional[str] = None,
    level_filter: Optional[str] = None,
) -> BytesIO:
    global _generator
    if _generator is None:
        _generator = PaidStudentsReportGenerator()
    title_suffix = f" ({level_filter})" if level_filter else ""
    return _generator.generate_report(
        payment_title=f"{payment_title}{title_suffix}",
        payment_amount=payment_amount,
        payment_category=payment_category,
        rows=rows,
        session_name=session_name,
    )


def generate_unpaid_students_pdf(
    payment_title: str,
    payment_amount: float,
    payment_category: str,
    rows: List[dict],
    session_name: Optional[str] = None,
    level_filter: Optional[str] = None,
    generated_at: Optional[datetime] = None,
) -> BytesIO:
    """Generate pixel-perfect Swiss-Brutalist Unpaid Students Roster PDF (Landscape A4)."""
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.units import inch
    from reportlab.lib import colors
    from reportlab.pdfgen import canvas

    T.ensure_fonts()
    disp_bold = T.font_name(T.DISPLAY_BOLD)
    body_reg = T.font_name(T.BODY_REG)
    body_bold = T.font_name(T.BODY_BOLD)
    mono_reg = T.font_name(T.MONO_REG)
    mono_bold = T.font_name(T.MONO_BOLD)
    naira_bold = T.font_name(T.NAIRA_BOLD)

    pagesize = landscape(A4)
    W, H = pagesize
    margin = 0.48 * inch
    gen_time = generated_at or datetime.now()
    total_outstanding = float(payment_amount or 0) * len(rows)
    level_tag = f" ({level_filter})" if level_filter else ""

    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=pagesize)
    T.set_pdf_metadata(
        pdf,
        title=f"IESAUI Unpaid Roster - {payment_title}{level_tag}",
        subject=(
            f"Unpaid Students Roster | {payment_title}{level_tag}"
            + (f" | Session {session_name}" if session_name else "")
            + f" | {len(rows)} Unpaid"
        ),
        keywords=", ".join(filter(None, [
            "IESAUI", "University of Ibadan", "IPE", "Treasury", "Unpaid Roster",
            str(payment_category or "Dues"), str(session_name or ""), str(level_filter or ""),
        ])),
    )

    def draw_header(page_num: int = 1) -> float:
        pdf.setFillColor(colors.HexColor(T.PAPER))
        pdf.rect(0, 0, W, H, fill=True, stroke=False)

        bar_h = 6
        T.draw_signal_bar(pdf, 0, H - bar_h, W, bar_h)

        header_h = 68
        hb = H - bar_h - header_h
        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        pdf.rect(0, hb, W, header_h, fill=True, stroke=False)
        pdf.setFillColor(colors.HexColor(T.CRIMSON))
        pdf.rect(0, hb, W, 2.2, fill=True, stroke=False)

        logo_size = 42
        T.draw_logo_badge(pdf, margin, hb + (header_h - logo_size) / 2.0 + 1, logo_size, pad=4, border_color=T.WHITE, border_width=1.4)
        tx = margin + logo_size + 14

        pdf.setFillColor(colors.white)
        T.draw_tracked_text(
            pdf, tx, hb + 35,
            f"Unpaid Roster: {str(payment_title)[:36]}{level_tag}",
            disp_bold, 19, char_space=-0.5,
        )

        parts = [str(payment_category or "Dues").upper()]
        if session_name:
            parts.append(f"SESSION {session_name}")
        parts.append(T.fmt_currency_body(payment_amount or 0, 2))
        parts.append(f"{len(rows)} UNPAID")
        if total_outstanding > 0:
            parts.append(f"OUTSTANDING {T.fmt_currency_body(total_outstanding, 2)}")
        pdf.setFillColor(colors.HexColor("#A1A1AA"))
        sub_str = "  ·  ".join(parts)
        sub_font = naira_bold if "₦" in sub_str else mono_bold
        pdf.setFont(sub_font, 7.2)
        pdf.drawString(tx, hb + 17, sub_str)

        pdf.setFillColor(colors.HexColor(T.CRIMSON))
        T.draw_tracked_text(pdf, W - margin, hb + 37, f"PAGE {page_num}", mono_bold, 8.0, char_space=0.9, align="right")
        pdf.setFillColor(colors.HexColor("#A1A1AA"))
        T.draw_tracked_text(pdf, W - margin, hb + 20, f"GENERATED {gen_time.strftime('%d %b %Y').upper()}", mono_reg, 6.6, char_space=0.55, align="right")
        return hb - 16

    columns = [
        ("S/N", 34),
        ("STUDENT NAME", 162),
        ("MATRIC NO.", 86),
        ("LEVEL", 48),
        ("EMAIL", 162),
        ("PHONE", 90),
        ("STATUS", 84),
    ]
    available_w = W - 2 * margin
    scale = available_w / sum(c[1] for c in columns)
    columns = [(name, w * scale) for name, w in columns]

    row_h = 20
    header_row_h = 24

    def draw_table_header(y: float) -> float:
        x = margin
        pdf.setFillColor(colors.HexColor(T.CHARCOAL))
        pdf.rect(margin, y - header_row_h, available_w, header_row_h, fill=True, stroke=False)
        pdf.setFillColor(colors.HexColor(T.CRIMSON))
        pdf.rect(margin, y - header_row_h, available_w, 1.8, fill=True, stroke=False)
        pdf.setFillColor(colors.white)
        for col_name, col_w in columns:
            T.draw_tracked_text(pdf, x + 6, y - header_row_h + 8.5, col_name, mono_bold, 6.8, char_space=0.65)
            x += col_w
        return y - header_row_h

    def draw_footer():
        pdf.setStrokeColor(colors.HexColor(T.OBSIDIAN))
        pdf.setLineWidth(1.0)
        pdf.line(margin, margin - 1, W - margin, margin - 1)
        pdf.setFillColor(colors.HexColor(T.MUTED))
        T.draw_tracked_text(pdf, margin, margin - 12, "iesaui® · INDUSTRIAL & PRODUCTION ENGINEERING · UNIVERSITY OF IBADAN", mono_reg, 6.2, char_space=0.5)
        T.draw_tracked_text(pdf, W - margin, margin - 12, "CONFIDENTIAL · ADMIN TREASURY FOLLOW-UP", mono_bold, 6.2, char_space=0.5, align="right")

    def draw_page_watermark():
        T.draw_watermark_logo(pdf, W / 2.0, (margin + H - 74) / 2.0, size=230, angle=0)

    page_num = 1
    y = draw_table_header(draw_header(page_num))
    table_top_y = y + header_row_h

    for i, row in enumerate(rows):
        if y - row_h < margin + 14:
            draw_page_watermark()
            pdf.setStrokeColor(colors.HexColor(T.OBSIDIAN))
            pdf.setLineWidth(1.2)
            pdf.rect(margin, y, available_w, table_top_y - y, fill=False, stroke=True)
            draw_footer()
            pdf.showPage()
            page_num += 1
            y = draw_table_header(draw_header(page_num))
            table_top_y = y + header_row_h

        pdf.setFillColor(colors.white if i % 2 == 0 else colors.HexColor("#F5F5F5"))
        pdf.rect(margin, y - row_h, available_w, row_h, fill=True, stroke=False)
        pdf.setStrokeColor(colors.HexColor(T.SOFT_LINE))
        pdf.setLineWidth(0.5)
        pdf.line(margin, y - row_h, margin + available_w, y - row_h)

        x = margin
        status_text = "PENDING PROOF" if row.get("hasPendingTransfer") else "UNPAID"
        cells = [
            (str(i + 1), mono_reg),
            (row.get("name") or "N/A", body_bold),
            (row.get("matricNumber") or "N/A", mono_reg),
            (row.get("level") or "N/A", mono_bold),
            (row.get("email") or "", body_reg),
            (row.get("phone") or "—", mono_reg),
            (status_text, mono_bold),
        ]
        for idx_col, ((_, col_w), (cell_text, cf)) in enumerate(zip(columns, cells)):
            if idx_col == 6:
                pdf.setFillColor(colors.HexColor(T.GOLD if row.get("hasPendingTransfer") else T.CRIMSON))
            else:
                pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
            text = str(cell_text or "")
            max_chars = max(int(col_w / 4.4), 6)
            display = (text[:max_chars] + "...") if len(text) > max_chars else text
            pdf.setFont(cf, 7.2)
            pdf.drawString(x + 6, y - row_h + 6.5, display)
            x += col_w
        y -= row_h

    draw_page_watermark()
    pdf.setStrokeColor(colors.HexColor(T.OBSIDIAN))
    pdf.setLineWidth(1.2)
    pdf.rect(margin, y, available_w, table_top_y - y, fill=False, stroke=True)
    draw_footer()
    pdf.save()
    buffer.seek(0)
    return buffer
