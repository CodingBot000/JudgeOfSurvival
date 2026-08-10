export const EVENT_OVERLAY_ASSETS = {
  power_storm: scene("/background/ch_1.webp", "Storm over the lifeboat"),
  boat_damage: scene("/background/ch_1.webp", "Damaged lifeboat in rough water"),
  leak_spreads: scene("/background/night_ocean_horizon.webp", "Water rising around the lifeboat"),
  supplies_crack_hull: scene("/background/ch_1.webp", "Overloaded lifeboat"),
  capsize: scene("/background/ch_1.webp", "The lifeboat capsizes"),
  rescue_signal: scene("/background/night_sky_panorama.webp", "A distant rescue light"),
};

export const CHARACTER_OVERLAY_ASSETS = {
  chairman: "/character/base-cutout/vale_rich.webp",
  nurse: "/character/base-cutout/clara_nurse.webp",
  soldier: "/character/base-cutout/grant_soldier.webp",
  influencer: "/character/base-cutout/mia_influencer.webp",
  elder: "/character/base-cutout/theo_old_man.webp",
  stowaway: "/character/base-cutout/nox_hooded_man.webp",
};

function scene(imageSrc, imageAlt) {
  return {
    slides: [{ imageMode: "scene", imageSrc, imageAlt }],
  };
}
