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
    renderMode: 'unified',
    assets: {
      unifiedIdle: '../../assets/characters/whale/unified/idle.png',
      unifiedBlink: '../../assets/characters/whale/unified/blink.png',
      unifiedTypeLeft: '../../assets/characters/whale/unified/type_left.png',
      unifiedTypeRight: '../../assets/characters/whale/unified/type_right.png',
      unifiedMouseClickL: '../../assets/characters/whale/unified/mouse_click_l.png',
      unifiedMouseClickR: '../../assets/characters/whale/unified/mouse_click_r.png',
      unifiedYawn: '../../assets/characters/whale/unified/yawn.png',
      unifiedDaze: '../../assets/characters/whale/unified/daze.png',
      unifiedIdleBody: '../../assets/characters/whale/unified/idle_body.png',
      unifiedBlinkBody: '../../assets/characters/whale/unified/blink_body.png',
      unifiedYawnBody: '../../assets/characters/whale/unified/yawn_body.png',
      unifiedDazeBody: '../../assets/characters/whale/unified/daze_body.png',
      unifiedMouseArmIdle: '../../assets/characters/whale/unified/mouse_arm_idle.png',
      unifiedMouseArmClickL: '../../assets/characters/whale/unified/mouse_arm_click_l.png',
      unifiedMouseArmClickR: '../../assets/characters/whale/unified/mouse_arm_click_r.png',
      unifiedTypingBodyIdle: '../../assets/characters/whale/unified/typing_body_idle.png',
      unifiedTypingBodyBlink: '../../assets/characters/whale/unified/typing_body_blink.png',
      unifiedTypingBodyYawn: '../../assets/characters/whale/unified/typing_body_yawn.png',
      unifiedTypingBodyDaze: '../../assets/characters/whale/unified/typing_body_daze.png',
      unifiedTypeArmLeft: '../../assets/characters/whale/unified/type_arm_left.png',
      unifiedTypeArmRight: '../../assets/characters/whale/unified/type_arm_right.png',
      fullStand: '../../assets/characters/whale/full/stand.png',
      fullSipTea: '../../assets/characters/whale/full/sip_tea.png',
      fullStretch: '../../assets/characters/whale/full/stretch.png',
      fullBlink: '../../assets/characters/whale/full/blink.png',
      fullYawn: '../../assets/characters/whale/full/yawn.png',
      fullDaze: '../../assets/characters/whale/full/daze.png',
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
    unifiedConfig: {
      centerX: 210,
      bottomY: 364,
      drawSize: 336,
      keyBadgeY: 274,
      keyBadgeLeftX: 168,
      keyBadgeRightX: 248,
      mouseClickLeft: { x: 123, y: 321 },
      mouseClickRight: { x: 109, y: 320 },
      mouseTiltMaxRad: 0.032,
      workHeadAnchor: { x: -2, y: -214, scale: 0.86 },
      fullHeadAnchor: { x: -1, y: -222, scale: 0.78 },
      workEyeAnchor: { x: -2.6, y: -180.5, scale: 0.90 },
      fullEyeAnchor: { x: 0, y: -191.3, scale: 0.82 },
      stretchEyeAnchor: { x: 0, y: -165.8, scale: 0.86 },
      costumePlacements: {
        nightcap: {
          work: { x: -2, y: -252, w: 170, h: 158, rot: -0.22, pivotX: 0.35, pivotY: 0.61 },
          full: { x: -2, y: -244, w: 138, h: 130, rot: -0.20, pivotX: 0.35, pivotY: 0.61 },
          stretch: { x: -2, y: -246, w: 136, h: 128, rot: -0.19, pivotX: 0.35, pivotY: 0.61 }
        },
        beret: {
          work: { x: -2, y: -248, w: 142, h: 142, rot: -0.12, pivotX: 0.50, pivotY: 0.72 },
          full: { x: -2, y: -242, w: 118, h: 118, rot: -0.12, pivotX: 0.50, pivotY: 0.72 },
          stretch: { x: -1, y: -243, w: 118, h: 118, rot: -0.10, pivotX: 0.50, pivotY: 0.72 }
        },
        crown: {
          work: { x: -1, y: -255, w: 88, h: 88, rot: 0.03, pivotX: 0.50, pivotY: 0.74 },
          full: { x: -1, y: -249, w: 74, h: 74, rot: 0.03, pivotX: 0.50, pivotY: 0.74 },
          stretch: { x: 0, y: -251, w: 74, h: 74, rot: 0.03, pivotX: 0.50, pivotY: 0.74 }
        },
        headphones: {
          work: { x: -2, y: -206, w: 196, h: 196, rot: 0, pivotX: 0.50, pivotY: 0.52 },
          full: { x: -1, y: -206, w: 162, h: 162, rot: 0, pivotX: 0.50, pivotY: 0.52 },
          stretch: { x: -1, y: -206, w: 160, h: 160, rot: 0, pivotX: 0.50, pivotY: 0.52 }
        },
        sunglasses: {
          work: { x: -2.6, y: -181.5, w: 108, h: 108, rot: 0, pivotX: 0.50, pivotY: 0.50 },
          full: { x: 0, y: -191.5, w: 92, h: 92, rot: 0, pivotX: 0.50, pivotY: 0.50 },
          stretch: { x: 0, y: -191.5, w: 92, h: 92, rot: 0, pivotX: 0.50, pivotY: 0.50 }
        }
      },
      mouseArmRig: {
        elbow: { x: 178, y: 370 },
        wrist: { x: 137, y: 426 },
        box: { x0: 66, y0: 356, x1: 202, y1: 492 },
        minDx: -24,
        maxDx: 4,
        minDy: -12,
        maxDy: 12,
        handRotFactor: 0.32
      },
      typingArmRig: {
        elbowY: 372,
        wristY: 424,
        armBottomY: 460,
        restDy: -12,
        strikeDy: 2.5,
        leftGlowCenter: { x: 184, y: 444 },
        rightGlowCenter: { x: 318, y: 444 }
      },
      outfits: {}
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
    renderMode: 'unified',
    assets: {
      unifiedIdle: '../../assets/characters/starlight/unified/idle.png',
      unifiedBlink: '../../assets/characters/starlight/unified/blink.png',
      unifiedTypeLeft: '../../assets/characters/starlight/unified/type_left.png',
      unifiedTypeRight: '../../assets/characters/starlight/unified/type_right.png',
      unifiedMouseClickL: '../../assets/characters/starlight/unified/mouse_click_l.png',
      unifiedMouseClickR: '../../assets/characters/starlight/unified/mouse_click_r.png',
      unifiedYawn: '../../assets/characters/starlight/unified/yawn.png',
      unifiedDaze: '../../assets/characters/starlight/unified/daze.png',
      unifiedIdleBody: '../../assets/characters/starlight/unified/idle_body.png',
      unifiedBlinkBody: '../../assets/characters/starlight/unified/blink_body.png',
      unifiedYawnBody: '../../assets/characters/starlight/unified/yawn_body.png',
      unifiedDazeBody: '../../assets/characters/starlight/unified/daze_body.png',
      unifiedMouseArmIdle: '../../assets/characters/starlight/unified/mouse_arm_idle.png',
      unifiedMouseArmClickL: '../../assets/characters/starlight/unified/mouse_arm_click_l.png',
      unifiedMouseArmClickR: '../../assets/characters/starlight/unified/mouse_arm_click_r.png',
      unifiedTypingBodyIdle: '../../assets/characters/starlight/unified/typing_body_idle.png',
      unifiedTypingBodyBlink: '../../assets/characters/starlight/unified/typing_body_blink.png',
      unifiedTypingBodyYawn: '../../assets/characters/starlight/unified/typing_body_yawn.png',
      unifiedTypingBodyDaze: '../../assets/characters/starlight/unified/typing_body_daze.png',
      unifiedTypeArmLeft: '../../assets/characters/starlight/unified/type_arm_left.png',
      unifiedTypeArmRight: '../../assets/characters/starlight/unified/type_arm_right.png',
      fullStand: '../../assets/characters/starlight/full/stand.png',
      fullStretch: '../../assets/characters/starlight/full/stretch.png',
      fullSipTea: '../../assets/characters/starlight/full/sip_tea.png',
      fullBlink: '../../assets/characters/starlight/full/blink.png',
      fullYawn: '../../assets/characters/starlight/full/yawn.png',
      fullDaze: '../../assets/characters/starlight/full/daze.png',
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
    unifiedConfig: {
      centerX: 210,
      bottomY: 364,
      drawSize: 336,
      keyBadgeY: 274,
      keyBadgeLeftX: 168,
      keyBadgeRightX: 248,
      mouseClickLeft: { x: 123, y: 321 },
      mouseClickRight: { x: 109, y: 320 },
      mouseTiltMaxRad: 0.032,
      workHeadAnchor: { x: -2, y: -214, scale: 0.86 },
      fullHeadAnchor: { x: -1, y: -224, scale: 0.78 },
      workEyeAnchor: { x: -3.9, y: -184.4, scale: 0.90 },
      fullEyeAnchor: { x: -0.9, y: -193.7, scale: 0.78 },
      stretchEyeAnchor: { x: -0.9, y: -193.7, scale: 0.78 },
      costumePlacements: {
        nightcap: {
          work: { x: -2, y: -250, w: 168, h: 156, rot: -0.21, pivotX: 0.35, pivotY: 0.61 },
          full: { x: -1, y: -250, w: 138, h: 130, rot: -0.20, pivotX: 0.35, pivotY: 0.61 },
          stretch: { x: -2, y: -252, w: 138, h: 130, rot: -0.19, pivotX: 0.35, pivotY: 0.61 }
        },
        beret: {
          work: { x: -2, y: -249, w: 142, h: 142, rot: -0.11, pivotX: 0.50, pivotY: 0.72 },
          full: { x: -1, y: -248, w: 118, h: 118, rot: -0.11, pivotX: 0.50, pivotY: 0.72 },
          stretch: { x: -2, y: -250, w: 118, h: 118, rot: -0.10, pivotX: 0.50, pivotY: 0.72 }
        },
        crown: {
          work: { x: -2, y: -252, w: 88, h: 88, rot: 0.03, pivotX: 0.50, pivotY: 0.74 },
          full: { x: -1, y: -253, w: 74, h: 74, rot: 0.03, pivotX: 0.50, pivotY: 0.74 },
          stretch: { x: -2, y: -255, w: 74, h: 74, rot: 0.03, pivotX: 0.50, pivotY: 0.74 }
        },
        headphones: {
          work: { x: -3, y: -208, w: 196, h: 196, rot: 0, pivotX: 0.50, pivotY: 0.52 },
          full: { x: -1, y: -210, w: 162, h: 162, rot: 0, pivotX: 0.50, pivotY: 0.52 },
          stretch: { x: -2, y: -212, w: 160, h: 160, rot: 0, pivotX: 0.50, pivotY: 0.52 }
        },
        sunglasses: {
          work: { x: -3.9, y: -185.0, w: 108, h: 108, rot: 0, pivotX: 0.50, pivotY: 0.50 },
          full: { x: -0.9, y: -193.7, w: 92, h: 92, rot: 0, pivotX: 0.50, pivotY: 0.50 },
          stretch: { x: -0.9, y: -193.7, w: 92, h: 92, rot: 0, pivotX: 0.50, pivotY: 0.50 }
        }
      },
      mouseArmRig: {
        elbow: { x: 178, y: 370 },
        wrist: { x: 137, y: 426 },
        box: { x0: 66, y0: 356, x1: 202, y1: 492 },
        minDx: -24,
        maxDx: 4,
        minDy: -12,
        maxDy: 12,
        handRotFactor: 0.32
      },
      typingArmRig: {
        elbowY: 372,
        wristY: 424,
        armBottomY: 460,
        restDy: -12,
        strikeDy: 2.5,
        leftGlowCenter: { x: 184, y: 444 },
        rightGlowCenter: { x: 318, y: 444 }
      },
      outfits: {}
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
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini 娘',
    greeting: 'Sparkle Multimodal ✦ Nyan!',
    farewell: '星芒折叠中~ 下次见！',
    builtin: true,
    renderMode: 'unified',
    uiBadge: 'gemini',
    assets: {
      unifiedIdle: '../../assets/characters/gemini/unified/idle.png',
      unifiedBlink: '../../assets/characters/gemini/unified/blink.png',
      unifiedTypeLeft: '../../assets/characters/gemini/unified/type_left.png',
      unifiedTypeRight: '../../assets/characters/gemini/unified/type_right.png',
      unifiedMouseClickL: '../../assets/characters/gemini/unified/mouse_click_l.png',
      unifiedMouseClickR: '../../assets/characters/gemini/unified/mouse_click_r.png',
      unifiedYawn: '../../assets/characters/gemini/unified/yawn.png',
      unifiedDaze: '../../assets/characters/gemini/unified/daze.png',
      unifiedIdleBody: '../../assets/characters/gemini/unified/idle_body.png',
      unifiedBlinkBody: '../../assets/characters/gemini/unified/blink_body.png',
      unifiedYawnBody: '../../assets/characters/gemini/unified/yawn_body.png',
      unifiedDazeBody: '../../assets/characters/gemini/unified/daze_body.png',
      unifiedMouseArmIdle: '../../assets/characters/gemini/unified/mouse_arm_idle.png',
      unifiedMouseArmClickL: '../../assets/characters/gemini/unified/mouse_arm_click_l.png',
      unifiedMouseArmClickR: '../../assets/characters/gemini/unified/mouse_arm_click_r.png',
      unifiedTypingBodyIdle: '../../assets/characters/gemini/unified/typing_body_idle.png',
      unifiedTypingBodyBlink: '../../assets/characters/gemini/unified/typing_body_blink.png',
      unifiedTypingBodyYawn: '../../assets/characters/gemini/unified/typing_body_yawn.png',
      unifiedTypingBodyDaze: '../../assets/characters/gemini/unified/typing_body_daze.png',
      unifiedTypeArmLeft: '../../assets/characters/gemini/unified/type_arm_left.png',
      unifiedTypeArmRight: '../../assets/characters/gemini/unified/type_arm_right.png',
      fullStand: '../../assets/characters/gemini/full/stand.png',
      fullStretch: '../../assets/characters/gemini/full/stretch.png',
      fullSipTea: '../../assets/characters/gemini/full/sip_tea.png',
      fullBlink: '../../assets/characters/gemini/full/blink.png',
      fullYawn: '../../assets/characters/gemini/full/yawn.png',
      fullDaze: '../../assets/characters/gemini/full/daze.png',
      neutral: '../../assets/characters/gemini/unified/idle.png',
      blink: '../../assets/characters/gemini/unified/blink.png',
      yawn: '../../assets/characters/gemini/unified/yawn.png',
      daze: '../../assets/characters/gemini/unified/daze.png',
      lifted: '../../assets/characters/gemini/full/stand.png'
    },
    unifiedConfig: {
      centerX: 210,
      bottomY: 364,
      drawSize: 336,
      keyBadgeY: 274,
      keyBadgeLeftX: 168,
      keyBadgeRightX: 248,
      mouseClickLeft: { x: 126, y: 318 },
      mouseClickRight: { x: 112, y: 318 },
      mouseTiltMaxRad: 0.032,
      workHeadAnchor: { x: -2, y: -214, scale: 0.86 },
      fullHeadAnchor: { x: 2, y: -234, scale: 0.76 },
      workEyeAnchor: { x: -2.9, y: -179.7, scale: 0.88 },
      fullEyeAnchor: { x: 3.1, y: -206.3, scale: 0.72 },
      stretchEyeAnchor: { x: 3.1, y: -206.3, scale: 0.72 },
      costumePlacements: {
        nightcap: {
          work: { x: -4, y: -249, w: 132, h: 126, rot: -0.24, pivotX: 0.35, pivotY: 0.61 },
          full: { x: 0, y: -256, w: 112, h: 108, rot: -0.22, pivotX: 0.35, pivotY: 0.61 },
          stretch: { x: -1, y: -255, w: 116, h: 110, rot: -0.21, pivotX: 0.35, pivotY: 0.61 }
        },
        beret: {
          work: { x: -3, y: -245, w: 116, h: 116, rot: -0.14, pivotX: 0.50, pivotY: 0.72 },
          full: { x: 1, y: -254, w: 98, h: 98, rot: -0.14, pivotX: 0.50, pivotY: 0.72 },
          stretch: { x: 0, y: -253, w: 100, h: 100, rot: -0.12, pivotX: 0.50, pivotY: 0.72 }
        },
        crown: {
          work: { x: -3, y: -253, w: 78, h: 78, rot: 0.03, pivotX: 0.50, pivotY: 0.74 },
          full: { x: 1, y: -260, w: 66, h: 66, rot: 0.03, pivotX: 0.50, pivotY: 0.74 },
          stretch: { x: 0, y: -258, w: 68, h: 68, rot: 0.03, pivotX: 0.50, pivotY: 0.74 }
        },
        headphones: {
          work: { x: -3, y: -202, w: 184, h: 184, rot: 0, pivotX: 0.50, pivotY: 0.52 },
          full: { x: 2, y: -218, w: 150, h: 150, rot: 0, pivotX: 0.50, pivotY: 0.52 },
          stretch: { x: 1, y: -218, w: 150, h: 150, rot: 0, pivotX: 0.50, pivotY: 0.52 }
        },
        sunglasses: {
          work: { x: -2.9, y: -180.0, w: 104, h: 104, rot: 0, pivotX: 0.50, pivotY: 0.50 },
          full: { x: 3.1, y: -206.3, w: 84, h: 84, rot: 0, pivotX: 0.50, pivotY: 0.50 },
          stretch: { x: 3.1, y: -206.3, w: 84, h: 84, rot: 0, pivotX: 0.50, pivotY: 0.50 }
        }
      },
      mouseArmRig: {
        elbow: { x: 168, y: 392 },
        wrist: { x: 132, y: 432 },
        box: { x0: 90, y0: 384, x1: 192, y1: 482 },
        minDx: -18,
        maxDx: 4,
        minDy: -8,
        maxDy: 8,
        handRotFactor: 0.28
      },
      typingArmRig: {
        elbowY: 382,
        wristY: 422,
        armBottomY: 452,
        restDy: -4,
        strikeDy: 2.0,
        leftGlowCenter: { x: 215, y: 442 },
        rightGlowCenter: { x: 308, y: 442 }
      },
      outfits: {}
    },
    accessoryType: 'halo',
    theme: {
      deskTop: '#EEF2FF',
      deskEdge: '#C7D2FE',
      deskOutline: '#1E2048',
      keyboardBody: '#1E2048',
      keyboardTrim: '#8A6BFF',
      keycapIdle: '#F5F3FF',
      keycapIdleBorder: '#C4B5FD',
      keycapActive: '#6B7BFF',
      keycapGlow: 'rgba(138, 107, 255, 0.78)',
      mousepad: '#EDE9FE',
      mousepadBorder: '#8A6BFF',
      mouseBody: '#FDFBFF',
      mouseAccent: '#818CF8',
      mouseOutline: '#1E2048',
      sleeveMain: '#282654',
      sleeveLight: '#49428C',
      sleeveDark: '#1A1838',
      sleeveGold: '#FDE047',
      sleeveTrim: '#E699FF',
      laceColor: '#FFFFFF',
      laceShade: '#EBE6FF',
      bowColor: '#8A6BFF',
      skin: '#FFF0EC',
      skinShade: '#F8C4CE',
      outline: '#1E2048',
      particleType: 'star',
      particleColors: ['#6B7BFF', '#8A6BFF', '#D27BFF', '#F472B6', '#FDE047'],
      rightClickColor: '#F472B6',
      rightClickGlow: 'rgba(244, 114, 182, 0.36)'
    },
    anchors: {
      ...SHARED_BODY_ANCHORS,
      accessory: { x: 210, y: 96, width: 132, height: 132, pivotX: 0.5, pivotY: 0.5 }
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
    const rawTheme = item.theme && typeof item.theme === 'object' ? item.theme : {};
    const mergedTheme = {
      ...CHARACTERS.whale.theme,
      ...rawTheme,
      particleType: rawTheme.particleType || CHARACTERS.whale.theme.particleType,
      particleColors: (Array.isArray(rawTheme.particleColors) && rawTheme.particleColors.length >= 2)
        ? rawTheme.particleColors
        : CHARACTERS.whale.theme.particleColors
    };
    CUSTOM_CHARACTERS[item.id] = {
      ...item,
      theme: mergedTheme,
      renderMode: item.renderMode === 'rig2d'
        ? 'rig2d'
        : (item.renderMode === 'frames' ? 'frames' : (item.renderMode === 'smooth' ? 'smooth' : 'sprites')),
      ...(item.rigData ? { rigData: item.rigData } : {}),
      ...(item.frameData ? { frameData: item.frameData } : {}),
      ...(item.smoothData ? { smoothData: item.smoothData } : {}),
      builtin: false,
      anchors: baseAnchors
    };
  }
}

export function isRig2DCharacter(character) {
  return Boolean(character && character.renderMode === 'rig2d' && character.rigData);
}

export function isFramePetCharacter(character) {
  return Boolean(character && character.renderMode === 'frames');
}

export function isSmoothPetCharacter(character) {
  return Boolean(character && character.renderMode === 'smooth');
}

export function isUnifiedCharacter(character) {
  return Boolean(character && character.renderMode === 'unified' && character.assets?.unifiedIdle);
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
  if (isRig2DCharacter(character) || isFramePetCharacter(character) || isSmoothPetCharacter(character)) {
    return false;
  }
  return Boolean(
    character?.anchors?.fullArms &&
    sprites?.armMouseIdle &&
    sprites?.armTypeHover &&
    sprites?.armTypeTap
  );
}
