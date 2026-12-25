"""
PDF Receipt Generator for IESAUI Payments — Pixel-Perfect 1:1 Web Receipt Parity

Uses bundled static TTF fonts via pdf_theme:
  - Bricolage Grotesque (display headlines, wordmark, giant ₦ amount — native ₦ U+20A6!)
  - DM Sans (crisp UI body values)
  - JetBrains Mono (kickers, labels, references, stamps)
  - Sharp white-boxed logo badge on Obsidian #070707 masthead (never black-on-black!)
  - Exact single-sheet layout matching /dashboard/receipt 1:1:
      5-color signal bar -> Obsidian masthead -> flush #FAFAFA amount slab
      -> dashed tear-line -> 01 // PAYER RECORD -> 02 // PAYMENT SPECIFICATION
      -> QR verification strip -> Obsidian footer bar.
"""

from io import BytesIO
from datetime import datetime
from typing import Optional

from . import pdf_theme as T


class ReceiptGenerator:
    """Generate pixel-perfect Swiss-Brutalist A4 PDF receipts."""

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

    def generate_receipt(
        self,
        transaction_id: str,
        reference: str,
        student_name: str,
        student_email: str,
        student_level: str,
        payment_title: str,
        amount: float,
        paid_at: datetime,
        channel: str = "Online Payment",
        payment_type: str = "Departmental Dues",
        student_matric: Optional[str] = None,
        session_name: Optional[str] = None,
        student_department: Optional[str] = None,
        destination_bank: Optional[str] = None,
        destination_account: Optional[str] = None,
        destination_account_name: Optional[str] = None,
        status_label: str = "SUCCESSFUL",
    ) -> BytesIO:
        from reportlab.lib.units import inch
        from reportlab.lib import colors
        from reportlab.pdfgen import canvas
        from reportlab.lib.utils import ImageReader

        T.ensure_fonts()
        disp_bold = T.font_name(T.DISPLAY_BOLD)
        disp_extra = T.font_name(T.DISPLAY_EXTRA)
        body_reg = T.font_name(T.BODY_REG)
        body_bold = T.font_name(T.BODY_BOLD)
        mono_reg = T.font_name(T.MONO_REG)
        mono_bold = T.font_name(T.MONO_BOLD)

        session_label = (session_name or "").strip()
        dept_label = (student_department or "Industrial Engineering").strip()
        clean_status = (status_label or "SUCCESSFUL").strip().upper()

        buffer = BytesIO()
        pdf = canvas.Canvas(buffer, pagesize=self.pagesize)
        T.set_pdf_metadata(
            pdf,
            title=f"IESAUI Payment Receipt - {reference}",
            subject=(
                f"Official Payment Receipt | {payment_title}"
                + (f" | Session {session_label}" if session_label else "")
                + f" | Ref {reference}"
            ),
            keywords=", ".join(filter(None, [
                "IESAUI", "University of Ibadan", "IPE", "Payment Receipt",
                session_label, str(payment_type or "dues"), str(reference),
                str(student_matric or ""), clean_status,
            ])),
        )

        W, H = self.width, self.height
        margin = 0.56 * inch
        card_x = margin
        card_w = W - 2 * margin
        card_right = card_x + card_w
        inner_pad = 0.34 * inch
        ix = card_x + inner_pad
        ir = card_right - inner_pad

        # Build rows BEFORE drawing so the sheet height is razor-tight (zero wasted gaps)
        payer_rows = [
            ("FULL NAME", student_name, False),
            ("MATRIC NUMBER", student_matric or "N/A", False),
            ("LEVEL", str(student_level or "N/A"), False),
            ("DEPARTMENT", dept_label, False),
        ]

        spec_rows: list[tuple[str, str, bool]] = []
        if session_label:
            spec_rows.append(("ACADEMIC SESSION", session_label, False))
        spec_rows.extend([
            ("PAYMENT ITEM", str(payment_title or "Payment"), False),
            ("CATEGORY", str(payment_type or "dues"), False),
            ("METHOD", str(channel or "Online Payment"), False),
            ("REFERENCE", str(reference), True),
            ("DATE & TIME", paid_at.strftime("%d %b %Y, %H:%M"), False),
        ])
        if destination_bank:
            spec_rows.append(("DESTINATION BANK", str(destination_bank), False))
        if destination_account:
            spec_rows.append(("ACCOUNT NUMBER", str(destination_account), True))
        if destination_account_name:
            spec_rows.append(("ACCOUNT NAME", str(destination_account_name), False))

        # Exact section heights
        signal_h = 6.5
        header_h = 92
        amount_h = 104
        row_h = 24.5
        sec_head_h = 24
        sec_gap = 20
        body_top_pad = 24
        body_bot_pad = 22
        qr_strip_h = 78
        footer_h = 34

        payer_h = sec_head_h + len(payer_rows) * row_h
        spec_h = sec_head_h + len(spec_rows) * row_h
        body_h = body_top_pad + payer_h + sec_gap + spec_h + body_bot_pad
        total_card_h = signal_h + header_h + amount_h + body_h + qr_strip_h + footer_h

        # Center vertically on A4 cleanly (clamped safely to margins)
        card_top = min(H - 0.52 * inch, (H + total_card_h) / 2.0 + 6)
        card_bottom = card_top - total_card_h

        # ── Page paper background ──
        pdf.setFillColor(colors.HexColor(T.PAPER))
        pdf.rect(0, 0, W, H, fill=True, stroke=False)

        # ── Hard sharp offset shadow (matches web shadow-[6px_6px_0_0_#070707]) ──
        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        pdf.rect(card_x + 5, card_bottom - 5, card_w, total_card_h, fill=True, stroke=False)

        # ── White card base ──
        pdf.setFillColor(colors.white)
        pdf.rect(card_x, card_bottom, card_w, total_card_h, fill=True, stroke=False)

        # ── 1. 5-segment Swiss signal bar ──
        cur_y = card_top - signal_h
        T.draw_signal_bar(pdf, card_x, cur_y, card_w, signal_h)

        # ── 2. Full-width Obsidian Masthead ──
        cur_y -= header_h
        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        pdf.rect(card_x, cur_y, card_w, header_h, fill=True, stroke=False)
        # Crimson rule under masthead
        pdf.setFillColor(colors.HexColor(T.CRIMSON))
        pdf.rect(card_x, cur_y, card_w, 2.2, fill=True, stroke=False)

        # Sharp white square logo badge (razor-sharp on black!)
        logo_box_size = 48
        logo_y = cur_y + (header_h - logo_box_size) / 2.0 + 1
        T.draw_logo_badge(pdf, ix, logo_y, logo_box_size, pad=5, border_color=T.WHITE, border_width=1.5)

        text_x = ix + logo_box_size + 14
        T.draw_wordmark(pdf, text_x, logo_y + 23, size=23, text_color=T.WHITE, reg_color=T.CRIMSON)
        pdf.setFillColor(colors.HexColor("#9CA3AF"))
        T.draw_tracked_text(
            pdf, text_x, logo_y + 8,
            "INDUSTRIAL & PRODUCTION ENGINEERING · UNIVERSITY OF IBADAN",
            mono_reg, 6.2, char_space=0.55, align="left",
        )

        # Right side masthead label + green Session stamp (matches web 1:1)
        pdf.setFillColor(colors.HexColor(T.LIME))
        T.draw_tracked_text(
            pdf, ir, logo_y + 29,
            "OFFICIAL PAYMENT RECEIPT",
            mono_bold, 7.6, char_space=1.1, align="right",
        )
        if session_label:
            stamp_txt = f"SESSION: {session_label}"
            stamp_w = pdf.stringWidth(stamp_txt, mono_bold, 7.4) + max(len(stamp_txt) - 1, 0) * 0.7 + 16
            stamp_h = 19
            stamp_x = ir - stamp_w
            stamp_y = logo_y + 4
            pdf.setFillColor(colors.HexColor(T.LIME))
            pdf.rect(stamp_x, stamp_y, stamp_w, stamp_h, fill=True, stroke=False)
            pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
            T.draw_tracked_text(
                pdf, stamp_x + stamp_w / 2.0, stamp_y + 6.5,
                stamp_txt, mono_bold, 7.4, char_space=0.7, align="center",
            )

        # ── 3. Flush #FAFAFA Amount Slab (1:1 with web!) ──
        cur_y -= amount_h
        pdf.setFillColor(colors.HexColor(T.SUBTLE))
        pdf.rect(card_x, cur_y, card_w, amount_h, fill=True, stroke=False)

        # Kicker
        pdf.setFillColor(colors.HexColor("#71717A"))
        T.draw_tracked_text(
            pdf, ix, cur_y + amount_h - 30,
            "00 // TOTAL AMOUNT SETTLED",
            mono_bold, 7.2, char_space=1.0, align="left",
        )

        # Giant ₦ amount in Bricolage Grotesque ExtraBold (supports native ₦!)
        amount_str = T.fmt_currency(amount, decimals=2)
        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        T.draw_tracked_text(
            pdf, ix, cur_y + 26,
            amount_str, disp_extra, 36, char_space=-1.1, align="left",
        )

        # Right side PAID · SUCCESSFUL badge + Ref
        badge_txt = f"PAID · {clean_status}"
        badge_w = pdf.stringWidth(badge_txt, mono_bold, 7.2) + max(len(badge_txt) - 1, 0) * 0.75 + 20
        badge_h = 22
        badge_x = ir - badge_w
        badge_y = cur_y + amount_h - 49
        pdf.setFillColor(colors.HexColor(T.LIME))
        pdf.setStrokeColor(colors.HexColor(T.OBSIDIAN))
        pdf.setLineWidth(1.2)
        pdf.rect(badge_x, badge_y, badge_w, badge_h, fill=True, stroke=True)
        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        T.draw_tracked_text(
            pdf, badge_x + badge_w / 2.0, badge_y + 7.5,
            badge_txt, mono_bold, 7.2, char_space=0.75, align="center",
        )

        ref_disp = str(reference)
        if len(ref_disp) > 36:
            ref_disp = ref_disp[:33] + "..."
        pdf.setFillColor(colors.HexColor("#52525B"))
        pdf.setFont(mono_reg, 7.2)
        pdf.drawRightString(ir, cur_y + 30, f"Ref: {ref_disp}")

        # Dashed separator rule under amount slab (exact match to web!)
        T.draw_dashed_rule(pdf, card_x, cur_y, card_right, color="#B8B8C0", dash=(5, 3), width=1.1)

        # ── 4. Structured Specification Sections ──
        sy = cur_y - body_top_pad

        def draw_section(kicker: str, accent_hex: str, rows: list[tuple[str, str, bool]], start_y: float) -> float:
            # Square swatch + bold mono heading
            pdf.setFillColor(colors.HexColor(accent_hex))
            pdf.rect(ix, start_y - 10.5, 8.5, 8.5, fill=True, stroke=False)
            pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
            T.draw_tracked_text(pdf, ix + 15, start_y - 9.5, kicker, mono_bold, 7.8, char_space=1.0, align="left")

            rule_y = start_y - 18
            pdf.setStrokeColor(colors.HexColor(T.OBSIDIAN))
            pdf.setLineWidth(1.5)
            pdf.line(ix, rule_y, ir, rule_y)

            ry = rule_y
            for i, (lbl, val, is_mono) in enumerate(rows):
                if i > 0:
                    pdf.setStrokeColor(colors.HexColor(T.SOFT_LINE))
                    pdf.setLineWidth(0.6)
                    pdf.line(ix, ry, ir, ry)
                text_y = ry - row_h + 8.5
                pdf.setFillColor(colors.HexColor("#71717A"))
                T.draw_tracked_text(pdf, ix, text_y, lbl, mono_reg, 6.8, char_space=0.75, align="left")

                pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
                raw_val = str(val or "—")
                if is_mono:
                    val_font, val_size = mono_bold, 8.0
                else:
                    val_font, val_size = (disp_bold if "₦" in raw_val else body_bold), 9.0
                label_w = pdf.stringWidth(lbl, mono_reg, 6.8) + max(len(lbl) - 1, 0) * 0.75
                max_val_w = max((ir - ix) - label_w - 22, 120)
                val_str = T.fit_text_width(pdf, raw_val, val_font, val_size, max_val_w)
                pdf.setFont(val_font, val_size)
                pdf.drawRightString(ir, text_y, val_str)
                ry -= row_h
            return ry

        sy = draw_section("01 // PAYER RECORD", T.TEAL, payer_rows, sy)
        sy -= sec_gap
        sy = draw_section("02 // PAYMENT SPECIFICATION", T.CRIMSON, spec_rows, sy)

        # ── 5. QR Verification Strip ──
        qr_top = card_bottom + footer_h + qr_strip_h
        T.draw_dashed_rule(pdf, card_x, qr_top, card_right, color="#D4D4D8", dash=(4, 3), width=0.8)

        qr_data = T.receipt_qr_url(reference)
        qr_image = ImageReader(self.generate_qr_code(qr_data))
        qr_size = 54
        qr_x = ir - qr_size
        qr_y = card_bottom + footer_h + (qr_strip_h - qr_size) / 2.0
        pdf.setFillColor(colors.white)
        pdf.setStrokeColor(colors.HexColor(T.OBSIDIAN))
        pdf.setLineWidth(1.2)
        pdf.rect(qr_x - 3, qr_y - 3, qr_size + 6, qr_size + 6, fill=True, stroke=True)
        pdf.drawImage(qr_image, qr_x, qr_y, width=qr_size, height=qr_size,
                      preserveAspectRatio=True, mask="auto")

        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        pdf.setFont(body_bold, 8.8)
        pdf.drawString(ix, qr_y + 34, "Scan to verify this receipt")
        pdf.setFillColor(colors.HexColor(T.MUTED))
        pdf.setFont(body_reg, 7.6)
        pdf.drawString(ix, qr_y + 20, "Issued automatically after verified payment. No physical signature required.")
        if transaction_id:
            pdf.setFillColor(colors.HexColor("#9CA3AF"))
            pdf.setFont(mono_reg, 6.5)
            pdf.drawString(ix, qr_y + 6, f"TXN ID: {str(transaction_id)[:32]}")

        # ── 6. Obsidian Footer Bar (matches web!) ──
        pdf.setFillColor(colors.HexColor(T.OBSIDIAN))
        pdf.rect(card_x, card_bottom, card_w, footer_h, fill=True, stroke=False)
        pdf.setFillColor(colors.HexColor("#A1A1AA"))
        T.draw_tracked_text(
            pdf, ix, card_bottom + 13.5,
            "iesaui® · VERIFIED ELECTRONICALLY · NO SIGNATURE REQUIRED",
            mono_reg, 6.3, char_space=0.55, align="left",
        )
        T.draw_tracked_text(
            pdf, ir, card_bottom + 13.5,
            f"GENERATED {datetime.now().strftime('%d/%m/%Y')}",
            mono_reg, 6.3, char_space=0.55, align="right",
        )

        # Subtle low-opacity logo watermark embossed across the receipt ledger body
        body_top_y = card_top - signal_h - header_h - amount_h
        body_bot_y = card_bottom + footer_h + qr_strip_h
        T.draw_watermark_logo(pdf, card_x + card_w / 2.0, (body_top_y + body_bot_y) / 2.0, size=min(body_h * 0.74, 235), angle=-8)

        # ── Outer 2pt Obsidian Frame around entire card ──
        pdf.setStrokeColor(colors.HexColor(T.OBSIDIAN))
        pdf.setLineWidth(1.8)
        pdf.rect(card_x, card_bottom, card_w, total_card_h, fill=False, stroke=True)

        pdf.showPage()
        pdf.save()
        buffer.seek(0)
        return buffer


_receipt_generator = None


def generate_payment_receipt(
    transaction_id: str,
    reference: str,
    student_name: str,
    student_email: str,
    student_level: str,
    payment_title: str,
    amount: float,
    paid_at: datetime,
    channel: str = "Online Payment",
    payment_type: str = "Departmental Dues",
    student_matric: Optional[str] = None,
    session_name: Optional[str] = None,
    student_department: Optional[str] = None,
    destination_bank: Optional[str] = None,
    destination_account: Optional[str] = None,
    destination_account_name: Optional[str] = None,
    status_label: str = "SUCCESSFUL",
) -> BytesIO:
    """Generate a pixel-perfect Swiss-Brutalist payment receipt PDF."""
    global _receipt_generator
    if _receipt_generator is None:
        _receipt_generator = ReceiptGenerator()

    return _receipt_generator.generate_receipt(
        transaction_id=transaction_id,
        reference=reference,
        student_name=student_name,
        student_email=student_email,
        student_level=student_level,
        payment_title=payment_title,
        amount=amount,
        paid_at=paid_at,
        channel=channel,
        payment_type=payment_type,
        student_matric=student_matric,
        session_name=session_name,
        student_department=student_department,
        destination_bank=destination_bank,
        destination_account=destination_account,
        destination_account_name=destination_account_name,
        status_label=status_label,
    )
