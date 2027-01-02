import os
import smtplib
from email.message import EmailMessage


def send_email(to: str, subject: str, text: str) -> None:
    user = os.getenv("SMTP_USER")
    password = os.getenv("SMTP_APP_PASSWORD", "").replace(" ", "")
    if not user or not password:
        raise RuntimeError("SMTP_USER / SMTP_APP_PASSWORD not set")

    msg = EmailMessage()
    msg["From"] = f"Medora <{user}>"
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(text)

    try:
        with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=15) as smtp:
            smtp.login(user, password)
            smtp.send_message(msg)
    except (smtplib.SMTPException, OSError) as exc:
        print(f"[mail] failed: {exc!r}")
        raise RuntimeError("Could not send email via SMTP") from exc


def send_otp_email(to: str, code: str, minutes: int) -> None:
    send_email(
        to,
        "Your Medora verification code",
        f"Your Medora verification code is: {code}\n\n"
        f"It expires in {minutes} minutes. If you didn't request it, ignore this email.",
    )
