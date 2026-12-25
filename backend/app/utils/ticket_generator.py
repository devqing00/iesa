"""
PDF Event Ticket Generator for IESAUI — Swiss-Brutalist Boarding Pass

Uses bundled static TTF fonts via pdf_theme (Bricolage Grotesque, DM Sans, JetBrains Mono)
and sharp white-boxed logo badge on Obsidian #070707 masthead.
"""

from io import BytesIO
from datetime import datetime
from typing import Optional

from . import pdf_theme as T


class TicketGenerator:
    """Generate pixel-perfect Swiss-Brutalist PDF tickets for events."""

    def __init__(self):
        from reportlab.lib.pagesizes import A4
        self.pagesize = A4
        self.width, self.height = self.pagesize

    def generate_qr_code(self, data: str) -> BytesIO:
        import qrcode as qr_module
        qr = qr_module.QRCode(
            version=1,
            error_correction=qr_module.constants.ERROR_CORRECT_M,
            box_size=8,
            border=1,
        )
        qr.add_data(data)
        qr.make(fit=True)
        img = qr.make_image(fill_color=T.OBSIDIAN, back_color="white")
        buffer = BytesIO()
        img.save(buffer, format="PNG")
        buffer.seek(0)
        return buffer

    @staticmethod
    def _wrap_lines(pdf, text: str, font: str, size: float, max_w: float, max_lines: int = 2) -> list[str]:
        words = str(text or "").split()
        lines: list[str] = []
        current: list[str] = []
        for word in words:
            candidate = " ".join(current + [word])
            if pdf.stringWidth(candidate, font, size) <= max_w or not current:
                current.append(word)
            else:
                lines.append(" ".join(current))
                current = [word]
                if len(lines) >= max_lines:
                    break
        if current and len(lines) < max_lines:
            lines.append(" ".join(current))
        return lines

    def generate_ticket(
        self,
        event_id: str,
        event_title: str,
        event_date: datetime,
        event_location: str,
        student_name: str,
        student_email: str,
        student_level: str,
        reference: str,
        ticket_number: Optional[str] = None,
        event_category: str = "Event",
    ) -> BytesIO:
        from reportlab.lib.units import inch
        from reportlab.lib import colors
        from reportlab.pdfgen import canvas
        from reportlab.lib.utils import ImageReader

        T.ensure_fonts()
        disp_bold = T.font_name(T.DISPLAY_BOLD)
        disp_extra = T.font_name(T.DISPLAY_EXTRA)
        body_bold = T.font_name(T.BODY_BOLD)
        mono_reg = T.font_name(T.MONO_REG)
        mono_bold = T.font_name(T.MONO_BOLD)

        buffer = BytesIO()
        pdf = canvas.Canvas(buffer, pagesize=self.pagesize)
        ticket_ref = ticket_number or reference
        T.set_pdf_metadata(
            pdf,
            title=f"IESAUI Event Pass - {event_title}",
            subject=f"Official Event Pass | {event_title} | {event_date.strftime('%d %b %Y')} | Pass {ticket_ref}",
            keywords=", ".join(filter(None, [
                "IESAUI", "University of Ibadan", "IPE", "Event Pass", "Ticket",
                str(event_category or "Event"), str(ticket_ref), str(reference),
            ])),
        )

        W, H = self.width, self.height
        margin = 0.62 * inch
        card_x = margin
        card_w = W - 2 * margin
        card_right = card_x + card_w
        pad = 0.36 * inch
        ix = card_x + pad
        ir = card_right - pad

        signal_h = 6.5
        hero_h = 196
        body_h = 248
        footer_h = 34
        total_h = signal_h + hero_h + body_h + footer_h
        card_top = (H + total_h) / 2.0
        card_bottom = card_top - total_h

        # Paper background
        pdf.setFillColor(colors.HexColor(T.PAPER))
        pdf.rect(0, 0, W, H, fill=True, stroke=False)

        # Sharp hard shadow
        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        pdf.rect(card_x + 5, card_bottom - 5, card_w, total_h, fill=True, stroke=False)

        # Card body
        pdf.setFillColor(colors.white)
        pdf.rect(card_x, card_bottom, card_w, total_h, fill=True, stroke=False)

        # Signal bar (crimson accent top)
        cur_y = card_top - signal_h
        pdf.setFillColor(colors.HexColor(T.CRIMSON))
        pdf.rect(card_x, cur_y, card_w, signal_h, fill=True, stroke=False)

        # Obsidian Hero
        cur_y -= hero_h
        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        pdf.rect(card_x, cur_y, card_w, hero_h, fill=True, stroke=False)

        # White-boxed logo badge (crisp contrast!)
        logo_size = 38
        logo_y = cur_y + hero_h - 32 - logo_size
        T.draw_logo_badge(pdf, ix, logo_y, logo_size, pad=4, border_color=T.WHITE, border_width=1.4)
        T.draw_wordmark(pdf, ix + logo_size + 12, logo_y + 18, size=18, text_color=T.WHITE, reg_color=T.CRIMSON)
        pdf.setFillColor(colors.HexColor("#9CA3AF"))
        T.draw_tracked_text(pdf, ix + logo_size + 12, logo_y + 5, "OFFICIAL EVENT PASS", mono_reg, 6.4, char_space=1.0)

        # Category badge top-right
        cat_txt = str(event_category or "EVENT").upper()
        cat_w = pdf.stringWidth(cat_txt, mono_bold, 7.2) + max(len(cat_txt) - 1, 0) * 0.8 + 18
        pdf.setFillColor(colors.HexColor(T.CRIMSON))
        pdf.rect(ir - cat_w, logo_y + 10, cat_w, 20, fill=True, stroke=False)
        pdf.setFillColor(colors.white)
        T.draw_tracked_text(pdf, ir - cat_w / 2.0, logo_y + 17, cat_txt, mono_bold, 7.2, char_space=0.8, align="center")

        # Giant Event Title
        title_lines = self._wrap_lines(pdf, event_title, disp_extra, 30, card_w - 2 * pad, max_lines=2)
        ty = logo_y - 44
        pdf.setFillColor(colors.white)
        for line in title_lines:
            T.draw_tracked_text(pdf, ix, ty, line, disp_extra, 30, char_space=-0.9)
            ty -= 36

        # Perforated tear-line with sharp side notches
        T.draw_dashed_rule(pdf, card_x, cur_y, card_right, color=T.OBSIDIAN, dash=(5, 4), width=1.4)
        pdf.setFillColor(colors.HexColor(T.PAPER))
        pdf.rect(card_x - 1, cur_y - 7, 9, 14, fill=True, stroke=False)
        pdf.rect(card_right - 8, cur_y - 7, 9, 14, fill=True, stroke=False)

        # Pass Body
        body_top = cur_y
        cur_y -= body_h

        # Date & Venue row
        meta_y = body_top - 30
        pdf.setFillColor(colors.HexColor("#71717A"))
        T.draw_tracked_text(pdf, ix, meta_y, "DATE & TIME", mono_bold, 6.8, char_space=0.9)
        T.draw_tracked_text(pdf, ix + card_w * 0.50, meta_y, "VENUE", mono_bold, 6.8, char_space=0.9)

        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        pdf.setFont(disp_bold, 13)
        pdf.drawString(ix, meta_y - 19, event_date.strftime("%a, %d %b %Y"))
        pdf.setFillColor(colors.HexColor(T.MUTED))
        pdf.setFont(mono_reg, 8.2)
        pdf.drawString(ix, meta_y - 33, event_date.strftime("%I:%M %p"))

        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        pdf.setFont(disp_bold, 13)
        loc_str = str(event_location or "TBD")
        if len(loc_str) > 26:
            loc_str = loc_str[:23] + "..."
        pdf.drawString(ix + card_w * 0.50, meta_y - 19, loc_str)

        pdf.setStrokeColor(colors.HexColor(T.SOFT_LINE))
        pdf.setLineWidth(0.9)
        pdf.line(ix, meta_y - 48, ir, meta_y - 48)

        # Bordered Attendee + QR Stub Box (1:1 with web!)
        stub_top = meta_y - 64
        stub_h = 128
        stub_bot = stub_top - stub_h
        pdf.setFillColor(colors.HexColor(T.SUBTLE))
        pdf.setStrokeColor(colors.HexColor(T.OBSIDIAN))
        pdf.setLineWidth(1.5)
        pdf.rect(ix, stub_bot, card_w - 2 * pad, stub_h, fill=True, stroke=True)

        sp = 16
        pdf.setFillColor(colors.HexColor("#71717A"))
        T.draw_tracked_text(pdf, ix + sp, stub_top - 22, "ATTENDEE", mono_bold, 6.6, char_space=0.9)
        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        pdf.setFont(disp_bold, 14)
        pdf.drawString(ix + sp, stub_top - 40, str(student_name or "Attendee")[:28])
        pdf.setFillColor(colors.HexColor(T.MUTED))
        pdf.setFont(mono_reg, 7.6)
        pdf.drawString(ix + sp, stub_top - 53, f"{student_level}  ·  {str(student_email)[:28]}")

        pdf.setFillColor(colors.HexColor("#71717A"))
        T.draw_tracked_text(pdf, ix + sp, stub_top - 73, "PASS ID", mono_bold, 6.6, char_space=0.9)
        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        pdf.setFont(mono_bold, 10.5)
        pdf.drawString(ix + sp, stub_top - 88, str(ticket_ref)[:24])

        # Green Confirmed stamp
        st_txt = "CONFIRMED · ADMIT ONE"
        st_w = pdf.stringWidth(st_txt, mono_bold, 6.6) + max(len(st_txt) - 1, 0) * 0.65 + 14
        pdf.setFillColor(colors.HexColor(T.LIME))
        pdf.setStrokeColor(colors.HexColor(T.OBSIDIAN))
        pdf.setLineWidth(1)
        pdf.rect(ix + sp, stub_bot + 13, st_w, 17, fill=True, stroke=True)
        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        T.draw_tracked_text(pdf, ix + sp + st_w / 2.0, stub_bot + 19, st_txt, mono_bold, 6.6, char_space=0.65, align="center")

        # QR Code right inside stub — encodes scannable pass URL
        qr_data = T.ticket_qr_url(event_id, reference or ticket_ref)
        qr_img = ImageReader(self.generate_qr_code(qr_data))
        qr_size = 90
        qr_x = ir - sp - qr_size - 6
        qr_y = stub_bot + (stub_h - qr_size) / 2.0
        pdf.setFillColor(colors.white)
        pdf.setStrokeColor(colors.HexColor(T.OBSIDIAN))
        pdf.setLineWidth(1.4)
        pdf.rect(qr_x - 5, qr_y - 5, qr_size + 10, qr_size + 10, fill=True, stroke=True)
        pdf.drawImage(qr_img, qr_x, qr_y, width=qr_size, height=qr_size, preserveAspectRatio=True, mask="auto")

        # Footer Bar
        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        pdf.rect(card_x, card_bottom, card_w, footer_h, fill=True, stroke=False)
        pdf.setFillColor(colors.HexColor("#A1A1AA"))
        T.draw_tracked_text(pdf, ix, card_bottom + 13.5, "iesaui® · UNIVERSITY OF IBADAN", mono_reg, 6.6, char_space=0.6)
        T.draw_tracked_text(pdf, ir, card_bottom + 13.5, str(reference)[:28], mono_reg, 6.6, char_space=0.6, align="right")

        # Subtle low-opacity logo watermark embossed across the pass body
        T.draw_watermark_logo(pdf, card_x + card_w / 2.0, body_top - body_h / 2.0, size=185, angle=-8)

        # Outer 1.8pt frame
        pdf.setStrokeColor(colors.HexColor(T.OBSIDIAN))
        pdf.setLineWidth(1.8)
        pdf.rect(card_x, card_bottom, card_w, total_h, fill=False, stroke=True)

        # Tiny note below pass
        pdf.setFillColor(colors.HexColor("#71717A"))
        T.draw_tracked_text(
            pdf, W / 2.0, card_bottom - 24,
            "PRESENT THIS PASS (PRINTED OR ON SCREEN) AT THE ENTRANCE FOR CHECK-IN.",
            mono_reg, 6.8, char_space=0.55, align="center",
        )

        pdf.showPage()
        pdf.save()
        buffer.seek(0)
        return buffer


_ticket_generator = None


def generate_event_ticket(
    event_id: str,
    event_title: str,
    event_date: datetime,
    event_location: str,
    student_name: str,
    student_email: str,
    student_level: str,
    reference: str,
    ticket_number: Optional[str] = None,
    event_category: str = "Event",
) -> BytesIO:
    global _ticket_generator
    if _ticket_generator is None:
        _ticket_generator = TicketGenerator()
    return _ticket_generator.generate_ticket(
        event_id=event_id, event_title=event_title, event_date=event_date,
        event_location=event_location, student_name=student_name, student_email=student_email,
        student_level=student_level, reference=reference, ticket_number=ticket_number,
        event_category=event_category,
    )
