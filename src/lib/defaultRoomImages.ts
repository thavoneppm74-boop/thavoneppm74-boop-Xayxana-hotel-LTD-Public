import lobbyHeroImg from '../assets/images/hotel_lobby_hero_1795515484333.jpg';
import suitePreviewImg from '../assets/images/hotel_suite_preview_1795515485368.jpg';
import standardRoomImg from '../assets/images/standard_room_lao_1795524751566.jpg';
import deluxeRoomImg from '../assets/images/deluxe_room_lao_1795524752490.jpg';
import familyRoomImg from '../assets/images/family_room_lao_1795524752183.jpg';

export const DEFAULT_ROOM_TYPE_IMAGES: Record<string, string> = {
  single: standardRoomImg,
  twin: familyRoomImg,
  standard: standardRoomImg,
  deluxe: deluxeRoomImg,
  suite: suitePreviewImg,
  vip: lobbyHeroImg,
};

export const DEFAULT_FALLBACK_ROOM_IMAGE = deluxeRoomImg;

export {
  lobbyHeroImg,
  suitePreviewImg,
  standardRoomImg,
  deluxeRoomImg,
  familyRoomImg,
};
