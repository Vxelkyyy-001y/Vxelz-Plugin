import test from "node:test";
import assert from "node:assert/strict";
import { normalizeGiftEvent } from "../src/gifts.js";

test("normalizes gift id, name, sender and amount from modern payload", () => {
  const event = normalizeGiftEvent({
    gift: { id: 5655, name: "Rose", diamondCount: 1 },
    repeatCount: 3,
    user: { displayId: "viewer_1", nickname: "Viewer One" }
  });
  assert.deepEqual(event, {
    type: "gift",
    giftId: "5655",
    giftName: "Rose",
    amount: 3,
    diamondCount: 1,
    senderUsername: "viewer_1",
    senderName: "Viewer One"
  });
});

test("uses safe defaults for incomplete gift events", () => {
  const event = normalizeGiftEvent({});
  assert.equal(event.type, "gift");
  assert.equal(event.amount, 1);
  assert.equal(event.giftId, "");
  assert.equal(event.giftName, "");
});

test("normalizes the flat GiftMessage fields used by TikTokLiveConnector", () => {
  const event = normalizeGiftEvent({
    giftId: 5655,
    giftName: "Rose",
    diamondCount: 1,
    repeatCount: 4,
    user: { uniqueId: "creator_viewer", nickname: "Viewer Name" }
  });
  assert.equal(event.giftId, "5655");
  assert.equal(event.giftName, "Rose");
  assert.equal(event.amount, 4);
  assert.equal(event.diamondCount, 1);
  assert.equal(event.senderUsername, "creator_viewer");
  assert.equal(event.senderName, "Viewer Name");
});
