export function normalizeGiftEvent(data = {}) {
  const gift = data.gift || data.extendedGiftInfo || {};
  const user = data.user || {};
  const info = gift.info || {};
  const giftId = gift.id ?? gift.giftId ?? data.giftId ?? data.gift_id ?? info.id ?? "";
  const giftName = gift.name ?? gift.giftName ?? data.giftName ?? data.gift_name ?? info.name ?? "";
  const amount = Number(data.repeatCount ?? data.repeat_count ?? data.amount ?? data.giftAmount ?? 1);
  const diamondCount = Number(gift.diamondCount ?? gift.diamond_count ?? data.diamondCount ?? info.diamondCount ?? 0);
  return {
    type: "gift",
    giftId: String(giftId),
    giftName: String(giftName),
    amount: Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 1,
    diamondCount: Number.isFinite(diamondCount) && diamondCount >= 0 ? diamondCount : 0,
    senderUsername: String(user.displayId ?? user.uniqueId ?? user.unique_id ?? data.uniqueId ?? data.senderUsername ?? ""),
    senderName: String(user.nickname ?? user.nickName ?? data.nickname ?? data.senderName ?? "")
  };
}
