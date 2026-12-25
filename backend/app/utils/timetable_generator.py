"""
PDF Timetable Generator for IESAUI — Swiss-Brutalist Landscape A4

Uses bundled static TTF fonts via pdf_theme (Bricolage Grotesque, DM Sans, JetBrains Mono)
and sharp white-boxed logo badge on Obsidian #070707 masthead.
"""

from io import BytesIO
from datetime import datetime
from typing import List, Optional

from . import pdf_theme as T


class TimetableGenerator:
    """Generate pixel-perfect Swiss-Brutalist PDF timetable schedules."""

    TYPE_COLORS = {
        "lecture": (T.OBSIDIAN, T.WHITE),
        "practical": (T.CRIMSON, T.WHITE),
        "tutorial": (T.TEAL, T.OBSIDIAN),
    }

    DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

    def __init__(self):
        from reportlab.lib.pagesizes import A4, landscape
        self.pagesize = landscape(A4)
        self.width, self.height = self.pagesize

    def generate_timetable(
        self,
        classes: List[dict],
        student_name: str,
        student_level: int,
        session_name: str,
        generated_at: Optional[datetime] = None,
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

        buffer = BytesIO()
        pdf = canvas.Canvas(buffer, pagesize=self.pagesize)
        T.set_pdf_metadata(
            pdf,
            title=f"IESAUI Timetable - {student_level}L ({session_name})",
            subject=f"Weekly Class Timetable | {student_level}L | {student_name} | Session {session_name}",
            keywords=f"IESAUI, University of Ibadan, IPE, Timetable, Class Schedule, {student_level}L, {session_name}",
        )

        W, H = self.width, self.height
        margin = 0.44 * inch
        gen_time = generated_at or datetime.now()

        # Paper background
        pdf.setFillColor(colors.HexColor(T.PAPER))
        pdf.rect(0, 0, W, H, fill=True, stroke=False)

        # 5-segment signal bar
        bar_h = 6
        T.draw_signal_bar(pdf, 0, H - bar_h, W, bar_h)

        # Obsidian masthead
        header_h = 68
        hb = H - bar_h - header_h
        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        pdf.rect(0, hb, W, header_h, fill=True, stroke=False)
        pdf.setFillColor(colors.HexColor(T.CRIMSON))
        pdf.rect(0, hb, W, 2, fill=True, stroke=False)

        logo_size = 42
        T.draw_logo_badge(pdf, margin, hb + (header_h - logo_size) / 2.0 + 1, logo_size, pad=4, border_color=T.WHITE, border_width=1.4)
        tx = margin + logo_size + 14

        pdf.setFillColor(colors.white)
        T.draw_tracked_text(pdf, tx, hb + 35, "Class Timetable", disp_bold, 21, char_space=-0.6)
        pdf.setFillColor(colors.HexColor("#A1A1AA"))
        T.draw_tracked_text(
            pdf, tx, hb + 18,
            f"{student_level}L  ·  {session_name}  ·  {str(student_name).upper()}",
            mono_bold, 7.2, char_space=0.75,
        )

        T.draw_wordmark(pdf, W - margin - 62, hb + 37, size=17, text_color=T.WHITE, reg_color=T.CRIMSON)
        pdf.setFillColor(colors.HexColor("#A1A1AA"))
        T.draw_tracked_text(
            pdf, W - margin, hb + 19,
            f"GENERATED {gen_time.strftime('%d %b %Y · %I:%M %p').upper()}",
            mono_reg, 6.6, char_space=0.55, align="right",
        )

        # Group classes by day
        schedule: dict[str, list] = {day: [] for day in self.DAYS}
        for cls in classes:
            day = cls.get("day", "")
            if day in schedule:
                schedule[day].append(cls)
        for day in self.DAYS:
            schedule[day].sort(key=lambda c: c.get("startTime", "00:00"))

        # Day grid
        table_top = hb - 16
        table_w = W - 2 * margin
        col_w = table_w / len(self.DAYS)
        day_h = 26
        grid_bot = margin + 28

        for i, day in enumerate(self.DAYS):
            x = margin + i * col_w
            pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
            pdf.rect(x + 2, table_top - day_h, col_w - 4, day_h, fill=True, stroke=False)
            pdf.setFillColor(colors.HexColor(T.LIME if i % 2 == 0 else T.WHITE))
            T.draw_tracked_text(pdf, x + col_w / 2.0, table_top - day_h + 9.5, day.upper(), mono_bold, 7.6, char_space=0.9, align="center")

            pdf.setFillColor(colors.white)
            pdf.setStrokeColor(colors.HexColor(T.LINE))
            pdf.setLineWidth(0.6)
            pdf.rect(x + 2, grid_bot, col_w - 4, table_top - day_h - grid_bot, fill=True, stroke=True)

        # Class cards
        card_start_y = table_top - day_h - 6
        card_pad = 5.5
        card_gap = 5.5

        for i, day in enumerate(self.DAYS):
            x = margin + i * col_w + card_pad
            y = card_start_y
            cw = col_w - 2 * card_pad

            for cls in schedule[day]:
                course_code = str(cls.get("courseCode", ""))
                course_title = str(cls.get("courseTitle", ""))
                start_time = str(cls.get("startTime", ""))
                end_time = str(cls.get("endTime", ""))
                venue = str(cls.get("venue", ""))
                lecturer = str(cls.get("lecturer", ""))
                class_type = str(cls.get("type", cls.get("classType", "lecture"))).lower()

                bg_hex, text_hex = self.TYPE_COLORS.get(class_type, self.TYPE_COLORS["lecture"])
                card_h = 74 + (10 if lecturer else 0)
                if y - card_h < grid_bot + 6:
                    break

                pdf.setFillColor(colors.HexColor(bg_hex))
                pdf.setStrokeColor(colors.HexColor(T.OBSIDIAN))
                pdf.setLineWidth(1.0)
                pdf.rect(x, y - card_h, cw, card_h, fill=True, stroke=True)

                tc = colors.HexColor(text_hex)
                inner_max = cw - 12
                pdf.setFillColor(tc)
                pdf.setFont(disp_bold, 8.8)
                pdf.drawString(x + 6, y - 13, T.fit_text_width(pdf, course_code, disp_bold, 8.8, inner_max))

                pdf.setFont(mono_reg, 5.8)
                pdf.drawString(x + 6, y - 22.5, T.fit_text_width(pdf, f"{start_time} – {end_time}", mono_reg, 5.8, inner_max))

                pdf.setFont(body_bold, 6.8)
                pdf.drawString(x + 6, y - 34, T.fit_text_width(pdf, course_title, body_bold, 6.8, inner_max))

                pdf.setFont(body_reg, 6.2)
                pdf.drawString(x + 6, y - 45, T.fit_text_width(pdf, f"Venue: {venue}", body_reg, 6.2, inner_max))

                if lecturer:
                    pdf.setFont(body_reg, 6.0)
                    pdf.drawString(x + 6, y - 55, T.fit_text_width(pdf, f"Lect: {lecturer}", body_reg, 6.0, inner_max))

                badge_text = class_type.upper()
                badge_w = pdf.stringWidth(badge_text, mono_bold, 5.2) + 12
                pdf.setFillColor(colors.white if class_type == "lecture" else colors.HexColor(T.OBSIDIAN))
                pdf.rect(x + 6, y - card_h + 6, badge_w, 12, fill=True, stroke=False)
                pdf.setFillColor(colors.HexColor(T.OBSIDIAN) if class_type == "lecture" else colors.white)
                pdf.setFont(mono_bold, 5.2)
                pdf.drawCentredString(x + 6 + badge_w / 2.0, y - card_h + 9.8, badge_text)

                y -= card_h + card_gap

        # Subtle low-opacity logo watermark embossed cleanly over the weekly grid (baked 5% alpha PNG)
        grid_center_y = (grid_bot + (table_top - day_h)) / 2.0
        T.draw_watermark_logo(pdf, W / 2.0, grid_center_y, size=245, angle=0)

        # Legend + footer
        ly = margin + 9
        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        T.draw_tracked_text(pdf, margin, ly, "KEY:", mono_bold, 7.0, char_space=0.8)
        lx = margin + 32
        for type_name, (bg, _) in self.TYPE_COLORS.items():
            pdf.setFillColor(colors.HexColor(bg))
            pdf.rect(lx, ly - 1.5, 9, 9, fill=True, stroke=False)
            pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
            T.draw_tracked_text(pdf, lx + 13, ly, type_name.upper(), mono_bold, 6.6, char_space=0.6)
            lx += 82

        pdf.setFillColor(colors.HexColor(T.MUTED))
        T.draw_tracked_text(
            pdf, W - margin, ly,
            "iesaui® · UNIVERSITY OF IBADAN · SUBJECT TO DEPARTMENTAL UPDATES",
            mono_reg, 6.2, char_space=0.5, align="right",
        )

        pdf.showPage()
        pdf.save()
        buffer.seek(0)
        return buffer


_timetable_generator = None


def generate_timetable_pdf(
    classes: List[dict],
    student_name: str,
    student_level: int,
    session_name: str,
) -> BytesIO:
    global _timetable_generator
    if _timetable_generator is None:
        _timetable_generator = TimetableGenerator()
    return _timetable_generator.generate_timetable(
        classes=classes, student_name=student_name, student_level=student_level, session_name=session_name,
    )
