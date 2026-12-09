const SHARED_HAND_SPRITES = {
  type: {
    pivotX: 71,
    pivotY: 40,
    palmX: 164,
    palmY: 184,
    scale: 0.20,
    sleeveCap: { a: [102, 25], b: [20, 96], taper: 0.80 }
  },
  mouse: {
    pivotX: 178,
    pivotY: 44,
    palmX: 98,
    palmY: 200,
    scale: 0.20,
    sleeveCap: { a: [141, 31], b: [236, 100], taper: 0.80 }
  }
};

export const SHARED_FULL_ARMS = {
  mouse: {
    pivotX: 308,
    pivotY: 92,
    destX: 171,
    destY: 238,
    scale: 0.138,
    baseRotDeg: 2,
    clickRotDeg: 3,
    shadow: { cx: 151, cy: 281, rx: 14, ry: 6, deg: 12 },
    rippleCenter: { x: 151.5, y: 282 }
  },
  typeHover: {
    pivotX: 345,
    pivotY: 118,
    destX: 246,
    destY: 239,
    scale: 0.135,
    baseRotDeg: 4,
    shadow: { cx: 222, cy: 270, rx: 12, ry: 5, deg: 12 }
  },
  typeTap: {
    pivotX: 204,
    pivotY: 92,
    destX: 247,
    destY: 238,
    scale: 0.138,
    baseRotDeg: -6,
    shadow: { cx: 261, cy: 274, rx: 14, ry: 6, deg: -12 }
  }
};

export const SHARED_BODY_ANCHORS = {
  bodyCenterX: 210,
  bodyBottomY: 330,
  bodyWidth: 256,
  bodyHeight: 256,
  leftShoulder: { x: 171, y: 252 },
  rightShoulder: { x: 248, y: 252 },
  mouseShoulder: { x: 171, y: 252 },
  typeShoulder: { x: 248, y: 252 },
  stretchLeftShoulder: { x: 184, y: 244 },
  stretchRightShoulder: { x: 236, y: 244 },
  leftRestHand: { x: 248, y: 264 },
  handSprites: SHARED_HAND_SPRITES
};

export const CHARACTERS = {
  whale: {
    id: 'whale',
    name: '鲸鱼娘',
    greeting: '咕噜噜~ 交给我吧！',
    farewell: '下班游走啦~',
    builtin: true,
    assets: {
      neutral: '../../assets/characters/whale/neutral.png',
      blink: '../../assets/characters/whale/blink.png',
      yawn: '../../assets/characters/whale/yawn.png',
      daze: '../../assets/characters/whale/daze.png',
      neutralArmless: '../../assets/characters/whale/neutral_armless.png',
      blinkArmless: '../../assets/characters/whale/blink_armless.png',
      yawnArmless: '../../assets/characters/whale/yawn_armless.png',
      dazeArmless: '../../assets/characters/whale/daze_armless.png',
      stretch: '../../assets/characters/whale/stretch.png',
      stretch1: '../../assets/characters/whale/stretch_1.png',
      stretch3: '../../assets/characters/whale/stretch_3.png',
      wave: '../../assets/characters/whale/wave.png',
      lifted: '../../assets/characters/whale/lifted.png',
      wallPeek: '../../assets/characters/whale/wall_peek.png',
      handType: '../../assets/characters/whale/hand_type.png',
      handMouse: '../../assets/characters/whale/hand_mouse.png',
      armMouseIdle: '../../assets/characters/whale/arm_mouse_idle.png',
      armMouseClick: '../../assets/characters/whale/arm_mouse_click.png',
      armTypeHover: '../../assets/characters/whale/arm_type_hover.png',
      armTypeTap: '../../assets/characters/whale/arm_type_tap.png',
      accessory: '../../assets/characters/whale/tail.png'
    },
    accessoryType: 'tail',
    theme: {
      deskTop: '#EBF5FF',
      deskEdge: '#B8DBFF',
      deskOutline: '#2B3A67',
      keyboardBody: '#27365B',
      keyboardTrim: '#60A5FA',
      keycapIdle: '#EFF6FF',
      keycapIdleBorder: '#93C5FD',
      keycapActive: '#38BDF8',
      keycapGlow: 'rgba(56, 189, 248, 0.72)',
      mousepad: '#D8ECFF',
      mousepadBorder: '#7DD3FC',
      mouseBody: '#F8FBFF',
      mouseAccent: '#38BDF8',
      mouseOutline: '#2B3A67',
      sleeveMain: '#30385F',
      sleeveLight: '#3E4B78',
      sleeveDark: '#1E2440',
      sleeveGold: '#D8B979',
      sleeveTrim: '#E2E8F0',
      laceColor: '#FFFFFF',
      laceShade: '#DCE8F8',
      bowColor: '#38BDF8',
      skin: '#FFE8DD',
      skinShade: '#F6BEB2',
      outline: '#273152',
      particleType: 'bubble',
      particleColors: ['#7DD3FC', '#38BDF8', '#BAE6FD', '#FFFFFF'],
      rightClickColor: '#F472B6',
      rightClickGlow: 'rgba(244, 114, 182, 0.32)'
    },
    anchors: {
      ...SHARED_BODY_ANCHORS,
      accessory: { x: 112, y: 224, width: 112, height: 112, pivotX: 0.78, pivotY: 0.72 },
      fullArms: SHARED_FULL_ARMS
    }
  },
  starlight: {
    id: 'starlight',
    name: '星光娘',
    greeting: '星光接班啦 ✨',
    farewell: '去宇宙打盹咯~',
    builtin: true,
    assets: {
      neutral: '../../assets/characters/starlight/neutral.png',
      blink: '../../assets/characters/starlight/blink.png',
      yawn: '../../assets/characters/starlight/yawn.png',
      daze: '../../assets/characters/starlight/daze.png',
      neutralArmless: '../../assets/characters/starlight/neutral_armless.png',
      blinkArmless: '../../assets/characters/starlight/blink_armless.png',
      yawnArmless: '../../assets/characters/starlight/yawn_armless.png',
      dazeArmless: '../../assets/characters/starlight/daze_armless.png',
      stretch: '../../assets/characters/starlight/stretch.png',
      stretch1: '../../assets/characters/starlight/stretch_1.png',
      stretch3: '../../assets/characters/starlight/stretch_3.png',
      wave: '../../assets/characters/starlight/wave.png',
      lifted: '../../assets/characters/starlight/lifted.png',
      wallPeek: '../../assets/characters/starlight/wall_peek.png',
      handType: '../../assets/characters/starlight/hand_type.png',
      handMouse: '../../assets/characters/starlight/hand_mouse.png',
      armMouseIdle: '../../assets/characters/starlight/arm_mouse_idle.png',
      armMouseClick: '../../assets/characters/starlight/arm_mouse_click.png',
      armTypeHover: '../../assets/characters/starlight/arm_type_hover.png',
      armTypeTap: '../../assets/characters/starlight/arm_type_tap.png',
      accessory: '../../assets/characters/starlight/halo.png'
    },
    accessoryType: 'halo',
    theme: {
      deskTop: '#F5F0FF',
      deskEdge: '#D8C7FF',
      deskOutline: '#382B5E',
      keyboardBody: '#322659',
      keyboardTrim: '#C084FC',
      keycapIdle: '#FAF5FF',
      keycapIdleBorder: '#D8B4FE',
      keycapActive: '#C084FC',
      keycapGlow: 'rgba(192, 132, 252, 0.75)',
      mousepad: '#EFE4FF',
      mousepadBorder: '#C084FC',
      mouseBody: '#FDFBFF',
      mouseAccent: '#A78BFA',
      mouseOutline: '#382B5E',
      sleeveMain: '#3C3B67',
      sleeveLight: '#4F427C',
      sleeveDark: '#292045',
      sleeveGold: '#E2C686',
      sleeveTrim: '#E9D5FF',
      laceColor: '#FFFFFF',
      laceShade: '#E8DFF8',
      bowColor: '#C084FC',
      skin: '#FFEBE4',
      skinShade: '#F6C1C4',
      outline: '#352854',
      particleType: 'star',
      particleColors: ['#E9D5FF', '#C084FC', '#FDE68A', '#93C5FD'],
      rightClickColor: '#FDE68A',
      rightClickGlow: 'rgba(253, 230, 138, 0.36)'
    },
    anchors: {
      ...SHARED_BODY_ANCHORS,
      accessory: { x: 210, y: 96, width: 132, height: 132, pivotX: 0.5, pivotY: 0.5 },
      fullArms: SHARED_FULL_ARMS
    }
  }
};

export const CUSTOM_CHARACTERS = {};

/**
 * 动态注册由设置与宠物工坊加载的自定义角色列表，兼容现有内置角色查询。
 */
export function registerCustomCharacters(list = []) {
  for (const key of Object.keys(CUSTOM_CHARACTERS)) {
    delete CUSTOM_CHARACTERS[key];
  }
  for (const item of list) {
    if (!item || !item.id || item.id in CHARACTERS) continue;
    const itemAnchors = item.anchors || {};
    const baseAnchors = {
      ...SHARED_BODY_ANCHORS,
      ...itemAnchors
    };
    const customFull = itemAnchors.fullArms;
    if (item.assets?.armMouseIdle || customFull) {
      baseAnchors.fullArms = {
        mouse: { ...SHARED_FULL_ARMS.mouse, ...(customFull?.mouse || {}) },
        typeHover: { ...SHARED_FULL_ARMS.typeHover, ...(customFull?.typeHover || {}) },
        typeTap: { ...SHARED_FULL_ARMS.typeTap, ...(customFull?.typeTap || {}) }
      };
    }
    CUSTOM_CHARACTERS[item.id] = {
      ...item,
      renderMode: item.renderMode === 'rig2d' ? 'rig2d' : 'sprites',
      ...(item.rigData ? { rigData: item.rigData } : {}),
      builtin: false,
      anchors: baseAnchors
    };
  }
}

export function isRig2DCharacter(character) {
  return Boolean(character && character.renderMode === 'rig2d' && character.rigData);
}

export function getAllCharacters() {
  return { ...CHARACTERS, ...CUSTOM_CHARACTERS };
}

export function getCharacterList() {
  return [...Object.values(CHARACTERS), ...Object.values(CUSTOM_CHARACTERS)];
}

export function getCharacter(id) {
  return CHARACTERS[id] || CUSTOM_CHARACTERS[id] || CHARACTERS.whale;
}

export function hasFullArmSprites(character, sprites) {
  if (isRig2DCharacter(character)) {
    return false;
  }
  return Boolean(
    character?.anchors?.fullArms &&
    sprites?.armMouseIdle &&
    sprites?.armTypeHover &&
    sprites?.armTypeTap
  );
}
