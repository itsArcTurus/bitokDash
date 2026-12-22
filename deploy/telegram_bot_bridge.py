"""Optional aiogram router for the existing bot. Register before its other routers."""
import os
import re
import aiohttp
from aiogram import Router
from aiogram.filters import BaseFilter, CommandStart, CommandObject
from aiogram.types import Message

bitok_link_router = Router(name="bitok_link")


class BitokStart(BaseFilter):
    async def __call__(self, message: Message, command: CommandObject) -> bool:
        return bool(command.args and command.args.startswith("bitok_"))


@bitok_link_router.message(CommandStart(deep_link=True), BitokStart())
async def link_bitok_account(message: Message, command: CommandObject):
    token = (command.args or "").removeprefix("bitok_")
    if message.chat.type != "private" or not message.from_user or message.chat.id != message.from_user.id:
        await message.answer("لینک اتصال بیتوک را در گفت‌وگوی خصوصی بات باز کنید.")
        return
    if not re.fullmatch(r"[a-zA-Z0-9_-]{32}", token):
        await message.answer("لینک اتصال معتبر نیست. از تنظیمات بیتوک لینک تازه بگیرید.")
        return
    base = os.getenv("BITOK_APP_URL", "").rstrip("/")
    secret = os.getenv("BITOK_TELEGRAM_BRIDGE_SECRET", "")
    if not base.startswith("https://") or len(secret) < 32:
        await message.answer("اتصال بیتوک هنوز فعال نشده است.")
        return
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15)) as session:
            async with session.post(
                base + "/api/integrations/telegram/link",
                json={"token": token, "chatId": str(message.chat.id), "userId": str(message.from_user.id)},
                headers={"Authorization": "Bearer " + secret},
                allow_redirects=False,
            ) as response:
                if response.status == 200:
                    await message.answer("حساب تلگرام به بیتوک متصل شد. اعلان‌های جدید اینجا ارسال می‌شوند.")
                elif response.status == 410:
                    await message.answer("لینک منقضی یا مصرف شده است. وضعیت اتصال را در بیتوک بررسی کنید یا لینک تازه بگیرید.")
                else:
                    await message.answer("اتصال انجام نشد. کمی بعد دوباره همین لینک را باز کنید.")
    except (aiohttp.ClientError, TimeoutError):
        await message.answer("ارتباط با بیتوک برقرار نشد. کمی بعد دوباره همین لینک را باز کنید.")
