import type { CharacterLook } from '../../entities/character';

export const PLAYER_LOOK: CharacterLook = { shirt: 0x2f6fde, accessory: 'cap', hairStyle: 'spiky' };

export const DUEL_RIVAL_LOOK: CharacterLook = { shirt: 0xe05252, shorts: 0x3a3a3a, accessory: 'headband', hairStyle: 'parted' };

/** Royal Rumble rivals' looks, keyed by rival id. */
export const RUMBLE_RIVAL_LOOKS: Record<string, CharacterLook> = {
  jun: { shirt: 0xe05252, shorts: 0x3a3a3a, accessory: 'headband', hairStyle: 'parted' },
  bea: { shirt: 0xff9f1c, shorts: 0x2b4a7a, hairStyle: 'bob' },
  migs: { shirt: 0x8ac926, shorts: 0x3a3a3a, accessory: 'cap', accent: 0x2b2b2b, hairStyle: 'spiky' },
  tess: { shirt: 0x9b5de5, shorts: 0x2b2b2b, accessory: 'headband', accent: 0xffd23f, hairStyle: 'bob' },
  paolo: { shirt: 0x2ec4b6, shorts: 0x1e3a5a, hairStyle: 'parted' },
};
