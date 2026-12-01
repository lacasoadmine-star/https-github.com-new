//#region Game Common

game.name = `MultiHot40`;
game.mobile = mobileDevice;

game.canvas.mobile.width.max = 1574;
game.canvas.mobile.height.max = 600;
game.canvas.mobile.width.x = -282;
game.canvas.mobile.height.y = -30;
game.canvas.mobile.height.direction = 'center';
game.canvas.mobile.top = 0;

game.canvas.vertical.width.max = 626;
game.canvas.vertical.height.max = 1314;
game.canvas.vertical.height.direction = 'start';
game.canvas.vertical.height.backgroundPosition = true;
game.canvas.vertical.top = 0;

game.formatNumber = true;
delete game.images.WinNumberComma;
delete game.images.BoxInfo;
delete game.images.BoxInfoLine;
//#endregion

//#region Load resources

buyRespinLoad = false;
buyFeatureLoad = false;
confirmPopupLoad = false;

game.url.image = `../../Content/Images/${game.name}${game.mobile ? '/Mobile' : ''}/Images/`;
game.url.sprite = `../../Content/Images/${game.name}${game.mobile ? '/Mobile' : ''}/Sprite/`;
game.url.spine = `../../Content/Images/${game.name}${game.mobile ? '/Mobile' : ''}/Spine/`;
game.url.sound = `../../Content/Sound/${game.name}/`;

autoPlaySprite = true;
betsSprite = true;
boxSprite = true;
doubleSprite = true;
lineSprite = true;
buttonsSprite = true;
buyBonusSprite = true;
freeSpinSprite = true;
giftSprite = true;
quickPlaySprite = true;
riskGameSprite = true;
startSprite = true;
winSprite = true;

if (mobileDevice) {
    game.imagesSprite = {
        'SpriteImage-Images-0': { spriteName: 'image', url: 'Sprites/Images-0.json' },
        'SpriteImage-Images-1': { spriteName: 'image', url: 'Sprites/Images-1.json' },
        'SpriteImage-Images-2': { spriteName: 'image', url: 'Sprites/Images-2.json' },
        'SpriteImage-Images-3': { spriteName: 'image', url: 'Sprites/Images-3.json' },
        'SpriteImage-Images-4': { spriteName: 'image', url: 'Sprites/Images-4.json' }
    };
}
else
{
        game.imagesSprite = {
        'SpriteImage-Images-0': { spriteName: 'image', url: 'Sprites/Images-0.json' },
        'SpriteImage-Images-1': { spriteName: 'image', url: 'Sprites/Images-1.json' },
        'SpriteImage-Images-2': { spriteName: 'image', url: 'Sprites/Images-2.json' },
        'SpriteImage-Images-3': { spriteName: 'image', url: 'Sprites/Images-3.json' },
        //'SpriteImage-Images-4': { spriteName: 'image', url: 'Sprites/Images-4.json' }
    };
}

game.images = {
    ...game.images,

    // Box
    Box0: { url: 'Box/0.png', texture: null, sprite: 'boxSprite' },
    Box1: { url: 'Box/1.png', texture: null, sprite: 'boxSprite' },
    Box2: { url: 'Box/2.png', texture: null, sprite: 'boxSprite' },
    Box3: { url: 'Box/3.png', texture: null, sprite: 'boxSprite' },
    Box4: { url: 'Box/4.png', texture: null, sprite: 'boxSprite' },
    Box5: { url: 'Box/5.png', texture: null, sprite: 'boxSprite' },
    Box6: { url: 'Box/6.png', texture: null, sprite: 'boxSprite' },
    Box7: { url: 'Box/7.png', texture: null, sprite: 'boxSprite' },

    BoxBlur0: { url: 'Box/Blur/0.png', texture: null, sprite: 'boxSprite' },
    BoxBlur1: { url: 'Box/Blur/1.png', texture: null, sprite: 'boxSprite' },
    BoxBlur2: { url: 'Box/Blur/2.png', texture: null, sprite: 'boxSprite' },
    BoxBlur3: { url: 'Box/Blur/3.png', texture: null, sprite: 'boxSprite' },
    BoxBlur4: { url: 'Box/Blur/4.png', texture: null, sprite: 'boxSprite' },
    BoxBlur5: { url: 'Box/Blur/5.png', texture: null, sprite: 'boxSprite' },
    BoxBlur6: { url: 'Box/Blur/6.png', texture: null, sprite: 'boxSprite' },
    BoxBlur7: { url: 'Box/Blur/7.png', texture: null, sprite: 'boxSprite' },

    BoxLine1: { url: 'Box/Line/1.png', texture: null, sprite: 'boxSprite' },
    BoxLine2: { url: 'Box/Line/2.png', texture: null, sprite: 'boxSprite' },
    BoxLine3: { url: 'Box/Line/3.png', texture: null, sprite: 'boxSprite' },
    BoxLine4: { url: 'Box/Line/4.png', texture: null, sprite: 'boxSprite' },
    BoxLine5: { url: 'Box/Line/5.png', texture: null, sprite: 'boxSprite' },
    BoxLine6: { url: 'Box/Line/6.png', texture: null, sprite: 'boxSprite' },
    BoxLine7: { url: 'Box/Line/7.png', texture: null, sprite: 'boxSprite' },
    BoxLine8: { url: 'Box/Line/8.png', texture: null, sprite: 'boxSprite' },
    BoxLine9: { url: 'Box/Line/9.png', texture: null, sprite: 'boxSprite' },
    BoxLine10: { url: 'Box/Line/10.png', texture: null, sprite: 'boxSprite' },
    BoxLine11: { url: 'Box/Line/11.png', texture: null, sprite: 'boxSprite' },
    BoxLine12: { url: 'Box/Line/12.png', texture: null, sprite: 'boxSprite' },
    BoxLine13: { url: 'Box/Line/13.png', texture: null, sprite: 'boxSprite' },
    BoxLine14: { url: 'Box/Line/14.png', texture: null, sprite: 'boxSprite' },
    BoxLine15: { url: 'Box/Line/15.png', texture: null, sprite: 'boxSprite' },
    BoxLine16: { url: 'Box/Line/16.png', texture: null, sprite: 'boxSprite' },
    BoxLine17: { url: 'Box/Line/17.png', texture: null, sprite: 'boxSprite' },
    BoxLine18: { url: 'Box/Line/18.png', texture: null, sprite: 'boxSprite' },
    BoxLine19: { url: 'Box/Line/19.png', texture: null, sprite: 'boxSprite' },
    BoxLine20: { url: 'Box/Line/20.png', texture: null, sprite: 'boxSprite' },
    BoxLine21: { url: 'Box/Line/21.png', texture: null, sprite: 'boxSprite' },
    BoxLine22: { url: 'Box/Line/22.png', texture: null, sprite: 'boxSprite' },
    BoxLine23: { url: 'Box/Line/23.png', texture: null, sprite: 'boxSprite' },
    BoxLine24: { url: 'Box/Line/24.png', texture: null, sprite: 'boxSprite' },
    BoxLine25: { url: 'Box/Line/25.png', texture: null, sprite: 'boxSprite' },
    BoxLine26: { url: 'Box/Line/26.png', texture: null, sprite: 'boxSprite' },
    BoxLine27: { url: 'Box/Line/27.png', texture: null, sprite: 'boxSprite' },
    BoxLine28: { url: 'Box/Line/28.png', texture: null, sprite: 'boxSprite' },
    BoxLine29: { url: 'Box/Line/29.png', texture: null, sprite: 'boxSprite' },
    BoxLine30: { url: 'Box/Line/30.png', texture: null, sprite: 'boxSprite' },
    BoxLine31: { url: 'Box/Line/31.png', texture: null, sprite: 'boxSprite' },
    BoxLine32: { url: 'Box/Line/32.png', texture: null, sprite: 'boxSprite' },
    BoxLine33: { url: 'Box/Line/33.png', texture: null, sprite: 'boxSprite' },
    BoxLine34: { url: 'Box/Line/34.png', texture: null, sprite: 'boxSprite' },
    BoxLine35: { url: 'Box/Line/35.png', texture: null, sprite: 'boxSprite' },
    BoxLine36: { url: 'Box/Line/36.png', texture: null, sprite: 'boxSprite' },
    BoxLine37: { url: 'Box/Line/37.png', texture: null, sprite: 'boxSprite' },
    BoxLine38: { url: 'Box/Line/38.png', texture: null, sprite: 'boxSprite' },
    BoxLine39: { url: 'Box/Line/39.png', texture: null, sprite: 'boxSprite' },
    BoxLine40: { url: 'Box/Line/40.png', texture: null, sprite: 'boxSprite' },

    Lines0: { url: 'Lines/0.png', texture: null, sprite: 'boxSprite' },
    Lines1: { url: 'Lines/1.png', texture: null, sprite: 'boxSprite' },
    Lines2: { url: 'Lines/2.png', texture: null, sprite: 'boxSprite' },
    Lines3: { url: 'Lines/3.png', texture: null, sprite: 'boxSprite' },
    Lines4: { url: 'Lines/4.png', texture: null, sprite: 'boxSprite' },
    Lines5: { url: 'Lines/5.png', texture: null, sprite: 'boxSprite' },
    Lines6: { url: 'Lines/6.png', texture: null, sprite: 'boxSprite' },
    Lines7: { url: 'Lines/7.png', texture: null, sprite: 'boxSprite' },

    // Double
    DoubleBackground: { url: 'Double/Background.png', texture: null, sprite: 'doubleSprite' },
    DoubleBlack: { url: 'Double/Black.png', texture: null, sprite: 'doubleSprite' },
    DoubleBlackActive: { url: 'Double/BlackActive.png', texture: null, sprite: 'doubleSprite' },
    DoubleBlackEffect: { url: 'Double/BlackEffect.png', texture: null, sprite: 'doubleSprite' },
    DoubleBlackHover: { url: 'Double/BlackHover.png', texture: null, sprite: 'doubleSprite' },
    DoubleRed: { url: 'Double/Red.png', texture: null, sprite: 'doubleSprite' },
    DoubleRedActive: { url: 'Double/RedActive.png', texture: null, sprite: 'doubleSprite' },
    DoubleRedEffect: { url: 'Double/RedEffect.png', texture: null, sprite: 'doubleSprite' },
    DoubleRedHover: { url: 'Double/RedHover.png', texture: null, sprite: 'doubleSprite' },
    DoubleClose: { url: 'Double/Close.png', texture: null, sprite: 'doubleSprite' },
    DoubleCloseActive: { url: 'Double/CloseActive.png', texture: null, sprite: 'doubleSprite' },
    DoubleCloseHover: { url: 'Double/CloseHover.png', texture: null, sprite: 'doubleSprite' },
    DoubleTake: { url: 'Double/Take.png', texture: null, sprite: 'doubleSprite' },
    DoubleTakeActive: { url: 'Double/TakeActive.png', texture: null, sprite: 'doubleSprite' },
    DoubleTakeHover: { url: 'Double/TakeHover.png', texture: null, sprite: 'doubleSprite' },
    DoubleCardHidden: { url: 'Double/Card/Hidden.png', texture: null, sprite: 'doubleSprite' },
    DoubleCardAce_Clubs: { url: 'Double/Card/Ace_Clubs.png', texture: null, sprite: 'doubleSprite' },
    DoubleCardAce_Diamonds: { url: 'Double/Card/Ace_Diamonds.png', texture: null, sprite: 'doubleSprite' },
    DoubleCardAce_Hearts: { url: 'Double/Card/Ace_Hearts.png', texture: null, sprite: 'doubleSprite' },
    DoubleCardAce_Spades: { url: 'Double/Card/Ace_Spades.png', texture: null, sprite: 'doubleSprite' },

    StartDefault: { url: 'Start/Default.png', texture: null, sprite: 'startSprite' },

    MultiplierBackground: { url: 'Multiplier/Background.png', Texture: null, sprite: startSprite },
    MultiplierNumbers: { url: 'Multiplier/Numbers.png', Texture: null, sprite: startSprite },
    MultiplierLight: { url: 'Multiplier/Light.png', Texture: null, sprite: startSprite },
};

if (mobileDevice) {
    game.images = {
        ...game.images,
        VerticalBoxBackground: { url: 'Vertical/Box/Background.png', texture: null, sprite: 'boxSprite' },

        VerticalDoubleBackground: { url: 'Vertical/Double/Background.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleBlack: { url: 'Vertical/Double/Black.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleBlackActive: { url: 'Vertical/Double/BlackActive.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleBlackEffect: { url: 'Vertical/Double/BlackEffect.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleBlackHover: { url: 'Vertical/Double/BlackHover.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleRed: { url: 'Vertical/Double/Red.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleRedActive: { url: 'Vertical/Double/RedActive.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleRedEffect: { url: 'Vertical/Double/RedEffect.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleRedHover: { url: 'Vertical/Double/RedHover.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleClose: { url: 'Vertical/Double/Close.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleCloseHover: { url: 'Vertical/Double/CloseHover.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleTake: { url: 'Vertical/Double/Take.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleTakeActive: { url: 'Vertical/Double/TakeActive.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleTakeHover: { url: 'Vertical/Double/TakeHover.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleCardHidden: { url: 'Vertical/Double/Card/Hidden.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleCardAce_Clubs: { url: 'Vertical/Double/Card/Ace_Clubs.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleCardAce_Diamonds: { url: 'Vertical/Double/Card/Ace_Diamonds.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleCardAce_Hearts: { url: 'Vertical/Double/Card/Ace_Hearts.png', texture: null, sprite: 'doubleSprite' },
        VerticalDoubleCardAce_Spades: { url: 'Vertical/Double/Card/Ace_Spades.png', texture: null, sprite: 'doubleSprite' },
    };
}

game.sprites = {
    ...game.sprites,
    //'Sprite-BoxWin': { spriteName: 'BoxWin', url: 'skeleton.json' },
    'Sprite-BoxWin-0': { spriteName: 'BoxWin', url: 'BoxWin/BoxWin-0.json' },
    'Sprite-BoxWin-1': { spriteName: 'BoxWin', url: 'BoxWin/BoxWin-1.json' },
    'Sprite-BoxWin-2': { spriteName: 'BoxWin', url: 'BoxWin/BoxWin-2.json' },
};

game.spines = {
    ...game.spines,
    'Spine-Win': { scale: 1, zIndex: 1, x: 0, y: 0, url: 'Win/Multi hot 5 Wilde wins.json', spineAnimations: [] },
    'Spine-Multiplier': { scale: 1, zIndex: 1, x: 0, y: 0, url: 'Start/multiplayer.json', spineAnimations: [] },
    'Spine-Logo': { scale: 1, zIndex: 1, x: 0, y: 0, url: 'Logo/multi hot 100 logo.json', spineAnimations: [] },
    'Spine-WinBox': { scale: 1, zIndex: 1, x: 0, y: 0, url: 'WinBox/skeleton.json', spineAnimations: [] },
    'Spine-Wild': { scale: 1, zIndex: 1, x: 0, y: 0, url: 'Wild/Multi hot Wild.json', spineAnimations: [] },
};

game.sounds = {
    ...game.sounds,

    Background: { url: 'Start/Background.mp3', sound: null, preload: false },
    ObjectMove: { url: 'Start/ObjectMove.mp3', sound: null, preload: false },
    DoubleWin: { url: 'Double/Win.mp3', sound: null, preload: false },
    DoubleLose: { url: 'Double/Lose.mp3', sound: null, preload: false },
    DoubleTake: { url: 'Buttons/DoubleTake.mp3', sound: null, preload: false },
    ButtonsDoubleTake: { url: 'Buttons/DoubleTake.mp3', sound: null, preload: false },
    WinMultiplier: { url: 'Start/WinMultiplier.mp3', sound: null, preload: false },
    Win: { url: 'Start/Win.mp3', sound: null, preload: false },
    BoxReelStop0: { url: 'Start/ReelStop1.mp3', sound: null, preload: false },
    BoxReelStop1: { url: 'Start/ReelStop2.mp3', sound: null, preload: false },
    BoxReelStop2: { url: 'Start/ReelStop3.mp3', sound: null, preload: false },
    BoxReelStop3: { url: 'Start/ReelStop4.mp3', sound: null, preload: false },
    BoxReelStop4: { url: 'Start/ReelStop5.mp3', sound: null, preload: false },
    BoxReelStopFast: { url: 'Start/ObjectMoveFast.mp3', sound: null, preload: false },
    WinCounter: { url: 'Start/WinCounter.mp3', sound: null, preload: false },
    ButtonsDefault: { url: 'Buttons/Button.mp3', sound: null, preload: false },

    //FreeSpinSpecial: { url: 'Start/Wild.mp3', sound: null, preload: false }, // როცა მოვა Wild-ი ეს ხმა უნდა გამოვიყენოთ
    WildExplosion: { url: 'Start/Wild Explosion.mp3', sound: null, preload: false }, // Wild-ის გახსნისას ეს ხმა უნდა გამოვიყენოთ
    ButtonsSpin: { url: 'Buttons/Spin.mp3', sound: null, preload: false }, // Spin-ის ღილაკის დაჭერისას ეს ხმა უნდა გამოვიყენოთ
};

game.texts = {
    ...game.texts,
    WinLinesStrips: { text: GetCaption('slots.board.quick.play.header'), style: { fontFamily: 'style2', fontSize: 20, fill: ['#fff23c'], align: 'left' } },
};

//#endregion

//#region Buttons Config

Buttons.config.riskGame.x = -10000;
Buttons.config.riskGame.y = -10000;

Buttons.config.buyBonus.x = -1000;
Buttons.config.buyBonus.y = -1000;

Buttons.config.spin.x = 1795
Buttons.config.spin.y = 455;

Buttons.config.spin.text.x = 140; // 
Buttons.config.spin.text.y = 98;

Buttons.config.spin.textStop.x = 139; // textStop
Buttons.config.spin.textStop.y = 171;

Buttons.config.autoPlay.x = 1867;
Buttons.config.autoPlay.y = 316;

Buttons.config.double.x = 1882;
Buttons.config.double.y = 195;

Buttons.config.doubleTake.x = 1882;
Buttons.config.doubleTake.y = 892;
Buttons.config.doubleTake.hitAreaPolygon = [7, 42, 30, 15, 61, 6, 89, 15, 107, 39, 111, 74, 94, 100, 55, 114, 27, 103, 10, 79];

Buttons.config.bet.x = 1867;
Buttons.config.bet.y = 745;

Buttons.config.quickPlay.x = 2021;
Buttons.config.quickPlay.y = 415;
Buttons.config.quickPlay.hitAreaPolygon = [18, 18, 73, 17, 76, 79, 13, 87];

Buttons.config.menu.x = 68;
Buttons.config.menu.y = 1080;

Buttons.config.soundOn.x = 2090;
Buttons.config.soundOn.y = 1060;

Buttons.config.soundOn.x = 2060;
Buttons.config.soundOn.y = 1085;

Buttons.config.soundOff.x = 2060;
Buttons.config.soundOff.y = 1085;

if (game.mobile) {
    Buttons.config.double.mobile.y = -10;
    Buttons.config.doubleTake.mobile.y = 427;

    Buttons.config.quickPlay.mobile.x = 955;
    Buttons.config.quickPlay.mobile.y = 155;
    Buttons.config.quickPlay.mobile.vertical.x = 570;
    Buttons.config.quickPlay.mobile.vertical.y = 716;

    Buttons.config.spin.mobile.text.x = 94;
    Buttons.config.spin.mobile.text.y = 64;
    Buttons.config.spin.mobile.vertical.text.x = 94;
    Buttons.config.spin.mobile.vertical.text.y = 64;

    Buttons.config.spin.mobile.textStop.x = 94;
    Buttons.config.spin.mobile.textStop.y = 114;
    Buttons.config.spin.mobile.vertical.textStop.x = 94;
    Buttons.config.spin.mobile.vertical.textStop.y = 114;

    Buttons.config.spin.mobile.vertical.x = 410;
    Buttons.config.spin.mobile.vertical.y = 730;
    Buttons.config.double.mobile.vertical.x = 235;
    Buttons.config.double.mobile.vertical.y = 790;
    Buttons.config.doubleTake.mobile.vertical.x = 693;
    Buttons.config.doubleTake.mobile.vertical.y = 790;
    Buttons.config.bet.mobile.vertical.x = 598;
    Buttons.config.bet.mobile.vertical.y = 780;
    Buttons.config.autoPlay.mobile.vertical.y = 780;

    Buttons.config.autoPlay.mobile.x = 862;
    Buttons.config.autoPlay.mobile.y = 90;

    Buttons.config.bet.mobile.x = 862;
    Buttons.config.bet.mobile.y = 358;
    Buttons.config.double.mobile.x = 870;
    Buttons.config.double.mobile.y = 10;
    Buttons.config.doubleTake.mobile.x = 870;
    Buttons.config.doubleTake.mobile.y = 453;

    Buttons.config.menu.mobile.scale = 1;
    Buttons.config.menu.mobile.x = 20;
    Buttons.config.menu.mobile.y = 485;

    Buttons.config.menu.mobile.vertical.scale = 0.7;
    Buttons.config.menu.mobile.vertical.x = 245;
    Buttons.config.menu.mobile.vertical.y = 940;
    Buttons.config.menu.mobile.vertical.hitAreaPolygon = [-9,-10,57,-10,58,42,-9,41];
    Buttons.config.menu.mobile.hitAreaPolygon = [-9,-10,57,-10,58,42,-9,41];

    Buttons.config.soundOn.mobile.vertical.y = 942;
    Buttons.config.soundOff.mobile.vertical.y = 942;

    Buttons.config.riskGame.mobile.x = -10000;
    Buttons.config.riskGame.mobile.y = -10000;
    Buttons.config.riskGame.mobile.vertical.x = -10000;
    Buttons.config.riskGame.mobile.vertical.y = -10000;

    Buttons.config.buyBonus.mobile.x = -1000;
    Buttons.config.buyBonus.mobile.y = -1000;
    Buttons.config.buyBonus.mobile.vertical.x = -1000;
    Buttons.config.buyBonus.mobile.vertical.y = -1000;

    Buttons.config.spin.mobile.zIndex = 5;
    Buttons.config.spin.mobile.vertical.zIndex = 5;
}

//#endregion

//#region Box Config

Box.config.line.allow = true;
Box.config.line.duration = 200;
Box.config.line.delay = 1500;
Box.config.line.x = 370;
Box.config.line.y = 470;

Box.config.background.x = 510;
Box.config.background.y = 75;

Box.config.boxContainer.y = -28;
Box.config.boxContainer.x = 248;
Box.config.boxContainer.scale = 1;
Box.config.boxWinContainer.y = -28;
Box.config.boxWinContainer.x = 256;

//BoxContainer
Box.config.container.x = 113;
Box.config.container.y = -27;
Box.config.container.scale = 0.95;

Box.config.blurRow = 1;
Box.config.spin.delay = 0;
Box.config.spin.columnDelay = 0;
Box.config.spin.startDelay = 0;
Box.config.spin.start = 15;
Box.config.spin.loop = 2;
Box.config.spin.startDuration = 125;
Box.config.spin.duration = 125;
Box.config.spin.endDuration = 125;
Box.config.spin.columnSoundSingle = false;
Box.config.spin.sound = 450;
Box.config.spin.turbo.allow = true;
Box.config.spin.turbo.columnDelay = 0;
Box.config.spin.turbo.startDelay = 0;
Box.config.spin.turbo.start = 15;
Box.config.spin.turbo.startDuration = 125;
Box.config.spin.turbo.duration = 200;
Box.config.spin.turbo.endDuration = 125;
Box.config.spin.turbo.sound = 900;

Box.config.defaults =
[
    3, 2, 6, 4, 4,
    2, 4, 5, 1, 1,
    3, 4, 7, 2, 4,
    3, 4, 7, 2, 4,
];

Box.config.count = 8; //სიმბოლოების რაოდენობა ტრიალის დროს
Box.config.row = 4;
Box.config.column = 5;
Box.config.width = 190;
Box.config.height = 190;
Box.config.left = 128;
Box.config.top = 333;

Box.config.mask = [290, 375, 1235, 375, 1235, 1135, 290, 1135];
Box.config.type = '';
Box.config.winNextFree = true;
Box.config.freeSpinIndex = 10;
Box.config.multiplierIndex = 11;

Box.config.wildAdd.allow = false;
// Box.config.wildAdd.type = 'boxWildAdd';
// Box.config.wildAdd.time = 100;
// Box.config.wildAdd.delay = 200;
// Box.config.wildAdd.boxAnimate.allow = false;
// Box.config.wildAdd.boxAnimate.name = '';
// Box.config.wildAdd.boxAnimate.loopName = '';
// Box.config.wildAdd.boxAnimate.x = 0;
// Box.config.wildAdd.boxAnimate.y = 0;
// Box.config.wildAdd.boxAnimate.scale = 1;

// Box.config.hideSymbolInColumns = {
//     allow: true,
//     columnsToHide: [0, 4],
//     hideSymbolName: "BoxBlur0",
//     showSymbolName: "BoxBlur1"
// };

let boxScale = game.mobile ? 0.46 : 1;

for (let i = 0; i < Box.config.count + 1; i++) {
    Box.config.settings.push(Box.info(i));

    Box.config.settings[i].normal.x = 0;
    Box.config.settings[i].normal.y = -306 * boxScale;
    Box.config.settings[i].blur.x = 0;
    Box.config.settings[i].blur.y = -306 * boxScale;

    Box.config.settings[i].blur.allow = true;
    Box.config.settings[i].info.allow = false;

    Box.config.settings[i].win = Box.winInfo(i);
    Box.config.settings[i].win.hideBox = false;
    Box.config.settings[i].win.name = 'BoxWin';
    Box.config.settings[i].win.loop = false;
    Box.config.settings[i].win.loopCount = 3;
    Box.config.settings[i].win.type = 'sprite';
    Box.config.settings[i].win.animation = 'animation';
    Box.config.settings[i].win.spriteSpeed = 1;
    Box.config.settings[i].win.spineSpeed = 0.35;
    Box.config.settings[i].win.spineTurboSpeed = 1;

    Box.config.settings[i].win.x = (game.mobile ? 24 : 48);
    Box.config.settings[i].win.y = game.mobile ? -7 : -5;

    Box.config.settings[i].win.scale = {
        x: game.mobile ? 0.28 : 0.58,
        y: game.mobile ? 0.46 : 0.98,
    };
}

if (game.mobile) {
    Box.config.width = 102;
    Box.config.height = 100;
    Box.config.left = 55;
    Box.config.top = 110;
    Box.config.mask = [60,130,640,130,640,530,60,530];

    Box.config.line.mobile.x = 130;
    Box.config.line.mobile.y = 140;
    Box.config.line.mobile.vertical.x = 130;
    Box.config.line.mobile.vertical.y = 140;
    Box.config.line.scale = 0.55;

    //Board Background
    Box.config.background.mobile.x = 225;
    Box.config.background.mobile.y = 0;
    Box.config.background.mobile.scale = 0.75;

    //Symbols
    Box.config.boxContainer.mobile.x = 118;
    Box.config.boxContainer.mobile.y = 0;
    Box.config.boxContainer.mobile.scale = 1;

    //BoxContainer
    Box.config.container.mobile.x = 85;
    Box.config.container.mobile.y = 2;
    Box.config.container.mobile.scale = 0.83;

    Box.config.container.mobile.vertical.x = 0;
    Box.config.container.mobile.vertical.y = -50;

    //Win Fire
    Box.config.boxWinContainer.mobile.x = 115;
    Box.config.boxWinContainer.mobile.y = 0;
    Box.config.boxWinContainer.mobile.scale = 1;

    //Board Background
    Box.config.background.mobile.vertical.x = 219;
    Box.config.background.mobile.vertical.y = 150;
    Box.config.background.mobile.vertical.scale = 0.81;
    Box.config.background.mobile.vertical.responsiveY = 0.5;

    //Symbols
    Box.config.boxContainer.mobile.vertical.x = 107;
    Box.config.boxContainer.mobile.vertical.y = 155;
    Box.config.boxContainer.mobile.vertical.scale = 1.07;
    Box.config.boxContainer.mobile.vertical.responsiveY = 0.5;

    //Win Fire
    Box.config.boxWinContainer.mobile.vertical.x = 100;
    Box.config.boxWinContainer.mobile.vertical.y = 150;
    Box.config.boxWinContainer.mobile.vertical.responsiveY = 0.5;
    Box.config.boxWinContainer.mobile.vertical.scale = 1.08;
}

Box.config.line.x = 300;
Box.config.line.y = 400;

//#endregion

//#region Common Config

Common.config.logo.container.y = 5;
Common.config.logo.container.x = 1460;
Common.config.logo.container.scale = 1.55;

Common.config.winVisible = false;
Common.config.winAnimate = true;

Common.config.container.zIndex = 1;
Common.config.background.x = 95;
Common.config.background.y = -9;

Common.config.bet.x = 140;
Common.config.bet.y = 10;
Common.config.betBackground.x = 550;
Common.config.betBackground.y = 13;
Common.config.balance.x = 135;
Common.config.balance.y = 10;
Common.config.balanceBackground.x = -105;
Common.config.balanceBackground.y = 13;

Common.config.win.x = 144;
Common.config.win.y = 10;
Common.config.winBackground.x = 220;
Common.config.winBackground.y = 10;
Common.config.winBackground.zIndex = 1;

Common.config.logo.win.allow = false;
Common.config.logo.win.x = -2;
Common.config.logo.winAmountImage.allow = false;

if (game.mobile) {
    Common.config.betBackground.mobile.x = 375;
    Common.config.betBackground.mobile.y = -15;
    Common.config.betBackground.mobile.scale = 0.7;

    Common.config.betBackground.mobile.vertical.x = 510;
    Common.config.betBackground.mobile.vertical.y = 923;
    Common.config.betBackground.mobile.vertical.scale = 1;

    Common.config.balance.mobile.x = 135;
    Common.config.balance.mobile.y = 17;
    Common.config.balance.mobile.vertical.x = 101;
    Common.config.balance.mobile.vertical.y = 9;

    Common.config.balanceBackground.mobile.x = -35;
    Common.config.balanceBackground.mobile.y = -15;
    Common.config.balanceBackground.mobile.scale = 0.7;

    Common.config.balanceBackground.mobile.vertical.x = 300;
    Common.config.balanceBackground.mobile.vertical.y = 923;
    Common.config.balanceBackground.mobile.vertical.scale = 1;

    Common.config.bet.mobile.x = 145;
    Common.config.bet.mobile.y = 17;
    Common.config.bet.mobile.vertical.x = 101;
    Common.config.bet.mobile.vertical.y = 9;

    Common.config.win.mobile.x = 145;
    Common.config.win.mobile.y = 17;
    Common.config.win.mobile.vertical.x = 155;
    Common.config.win.mobile.vertical.y = 18;

    Common.config.winBackground.mobile.x = 165;
    Common.config.winBackground.mobile.y = -17;
    Common.config.winBackground.mobile.scale = 0.7;

    Common.config.winBackground.mobile.vertical.x = 385;
    Common.config.winBackground.mobile.vertical.y = 675;
    Common.config.winBackground.mobile.vertical.responsiveY = 0.5;
    Common.config.winBackground.mobile.vertical.scale = 0.8;

    Common.config.background.x = -59;
    Common.config.background.y = 0;

    Common.config.logo.container.mobile.x = 684;
    Common.config.logo.container.mobile.y = -7;
    Common.config.logo.container.mobile.scale = 0.75;
    Common.config.logo.container.mobile.vertical.scale = 0.72;
    Common.config.logo.container.mobile.vertical.x = 669;
    Common.config.logo.container.mobile.vertical.y = 48;
    Common.config.logo.container.mobile.vertical.responsiveY = 0.5;
}

//#endregion

//#region Bets Config

Bets.config.background.color = 0x030719;
Bets.config.mask = [18, 14, 595, 13, 596, 616, 17, 617];
Bets.config.popupContainer.mobile.vertical.x = 260;
Bets.config.popupContainer.mobile.vertical.scale = 0.8;
Bets.config.popupContainer.mobile.vertical.responsiveX = 0;
Bets.config.popupContainer.mobile.vertical.responsiveY = 1;

Bets.config.background.mobile.x = game.canvas.mobile.width.x;
Bets.config.background.mobile.y = game.canvas.mobile.height.y;
Bets.config.background.mobile.vertical.y = -game.canvas.vertical.top;

//#endregion

//#region Bonus and BuyBonus Config

Bonus.config.allow = false;
BuyBonus.config.allow = false;

//#endregion

//#region AutoPlay Config

AutoPlay.config.close.x = 625;
AutoPlay.config.close.y = 20;
AutoPlay.config.save.x = 165;
AutoPlay.config.save.y = 600;
AutoPlay.config.saveText.x = 210;
AutoPlay.config.saveText.y = 35

AutoPlay.config.background.color = 0x030719;
AutoPlay.config.background.mobile.x = game.canvas.mobile.width.x;
AutoPlay.config.background.mobile.y = game.canvas.mobile.height.y;
AutoPlay.config.background.mobile.vertical.y = -game.canvas.vertical.top;
AutoPlay.config.spin.container.x = 1793;
AutoPlay.config.spin.container.y = 455;
AutoPlay.config.popup.x = -5;
AutoPlay.config.popup.y = 10;

AutoPlay.config.spin.text.x = 141;
AutoPlay.config.spin.text.y = 111;

AutoPlay.config.spin.container.mobile.vertical.zIndex = 6;
AutoPlay.config.spin.text.mobile.vertical.zIndex = 7;

AutoPlay.config.inputAmountCurrency.x = 165;

if (game.mobile) {
    AutoPlay.config.spin.container.mobile.vertical.x = 410;
    AutoPlay.config.spin.container.mobile.vertical.y = 730;
    AutoPlay.config.spin.container.mobile.vertical.responsiveX = 0;

    AutoPlay.config.spin.text.mobile.x = 95;
    AutoPlay.config.spin.text.mobile.y = 80;
    AutoPlay.config.spin.text.mobile.vertical.x = 94;
    AutoPlay.config.spin.text.mobile.vertical.y = 80;
}

//#endregion

//#region FreeSpin Config

FreeSpin.config.allow = false;
FreeSpin.config.multiplier.allow = false;
FreeSpin.config.multiplier.multiplierValue = 'image';
FreeSpin.config.extra.allow = false;
FreeSpin.config.start.allow = false;

//#endregion

//#region Double Config

Double.config.allow = true;
Double.config.redBlack.red.x = 110;
Double.config.redBlack.red.y = 339;
Double.config.redBlack.redText.x = 371 / 2;

Double.config.redBlack.black.y = 343;
Double.config.redBlack.blackText.x = 371 / 2;
Double.config.redBlack.blackText.y = 40;

Double.config.redBlack.card.x = 540;

Double.config.redBlack.take.x = 495;
Double.config.redBlack.take.y = 519;
Double.config.redBlack.takeText.x = 150;

Double.config.redBlack.text.x = 635;
Double.config.redBlack.text.y = 635;
Double.config.redBlack.amount.x = 300;
Double.config.redBlack.previous.x = 635;
Double.config.redBlack.previous.y = 59;
Double.config.redBlack.toWin.x = 981;
Double.config.redBlack.history.x = 635;

Double.config.redBlack.close.x = 1145;
Double.config.redBlack.close.y = 20;

if (game.mobile) {
    Double.config.redBlack.background.mobile.vertical.x = 0;
    Double.config.redBlack.container.mobile.vertical.x = 243;
    Double.config.redBlack.container.mobile.vertical.y = 65;
    Double.config.redBlack.container.mobile.vertical.responsiveY = 0;

    Double.config.redBlack.container.mobile.vertical.scale = 1;

    Double.config.redBlack.close.mobile.vertical.x = 438;
    Double.config.redBlack.close.mobile.vertical.y = 15;


    Double.config.redBlack.previous.mobile.vertical.x = 281 - 28;
    Double.config.redBlack.previous.mobile.vertical.y = 54;
    Double.config.redBlack.amount.mobile.vertical.x = 134;
    Double.config.redBlack.amount.mobile.vertical.y = 103;

    Double.config.redBlack.toWin.mobile.vertical.x = 383;
    Double.config.redBlack.toWin.mobile.vertical.y = 103;

    Double.config.redBlack.history.mobile.vertical.x = 281 - 28;
    Double.config.redBlack.history.mobile.vertical.y = 180;

    Double.config.redBlack.card.mobile.vertical.x = 185;
    Double.config.redBlack.card.mobile.vertical.y = 310;

    Double.config.redBlack.text.mobile.vertical.x = 281 - 21;
    Double.config.redBlack.text.mobile.vertical.y = 780;

    Double.config.redBlack.take.mobile.vertical.x = 150;
    Double.config.redBlack.take.mobile.vertical.y = 678;

    Double.config.redBlack.takeText.mobile.vertical.x = 219 / 2;
    Double.config.redBlack.takeText.mobile.vertical.y = 33;

    Double.config.redBlack.red.mobile.vertical.x = 35;
    Double.config.redBlack.red.mobile.vertical.y = 550;
    Double.config.background.mobile.x = game.canvas.mobile.width.x;
    Double.config.background.mobile.y = game.canvas.mobile.height.y;
    Double.config.background.mobile.vertical.y = -game.canvas.vertical.top;

    Double.config.redBlack.redText.mobile.vertical.x = 218 / 2;
    Double.config.redBlack.redText.mobile.vertical.y = 29;

    Double.config.redBlack.black.mobile.vertical.x = 275;
    Double.config.redBlack.black.mobile.vertical.y = 558;

    Double.config.redBlack.blackText.mobile.vertical.x = 218 / 2;
    Double.config.redBlack.blackText.mobile.vertical.y = 23;

    Double.config.redBlack.background.mobile.x = 0;
    Double.config.redBlack.container.mobile.x = 10;
    Double.config.redBlack.container.mobile.y = 0;
    Double.config.redBlack.container.mobile.responsiveY = 0;

    Double.config.redBlack.close.mobile.x = 1145;
    Double.config.redBlack.close.mobile.y = 27;

    Double.config.redBlack.previous.mobile.x = 657 + 10;
    Double.config.redBlack.previous.mobile.y = 49;
    Double.config.redBlack.amount.mobile.x = 320 + 10;
    Double.config.redBlack.amount.mobile.y = 48;

    Double.config.redBlack.toWin.mobile.x = 981;
    Double.config.redBlack.toWin.mobile.y = 48;

    Double.config.redBlack.history.mobile.x = 667;
    Double.config.redBlack.history.mobile.y = 81;

    Double.config.redBlack.card.mobile.x = 545;
    Double.config.redBlack.card.mobile.y = 218;

    Double.config.redBlack.text.mobile.x = 665;
    Double.config.redBlack.text.mobile.y = 654;

    Double.config.redBlack.take.mobile.x = 490;
    Double.config.redBlack.take.mobile.y = 519;

    Double.config.redBlack.takeText.mobile.x = 147;
    Double.config.redBlack.takeText.mobile.y = 50;

    Double.config.redBlack.red.mobile.x = 140;
    Double.config.redBlack.red.mobile.y = 280;

    Double.config.redBlack.redText.mobile.x = 374 / 2;
    Double.config.redBlack.redText.mobile.y = 55;

    Double.config.redBlack.black.mobile.x = 770;
    Double.config.redBlack.black.mobile.y = 290;

    Double.config.redBlack.blackText.mobile.x = 374 / 2;
    Double.config.redBlack.blackText.mobile.y = 43;
}

//#endregion

//#region Game Texts

// Win.config.allow = false;
game.texts.FooterWin.text = '{0}\n<text1>{1}</text1> <text2>{2}</text2>';
game.texts.FooterWin.style.fill = ['#fff23c'];
game.texts.FooterWin.style.fontSize = 28;
game.texts.FooterWin.text1.fontSize = 28;
game.texts.FooterWin.text2.fontSize = 20;

game.texts.FooterBet.style.fill = ['#fff23c'];
game.texts.FooterBalance.style.fill = ['#fff23c'];

game.texts.DoubleToWin.style.fill = ['#fff23c'];
game.texts.DoubleAmount.style.fill = ['#fff23c'];
game.texts.ButtonsSpin.style.fill = ['#ffffff'];
game.texts.ButtonsSpin.text1.fill = ['#ffffff'];
game.texts.ButtonsSpin.text2.fill = ['#ffffff'];
game.texts.BetsButton.style.fill = ['#ffffff'];
game.texts.BetsButton.text1.fill = ['#ffffff'];
game.texts.ButtonsSpinStop.style.fill = ['#ffffff'];
game.texts.ButtonsSpinStop.text1.fill = ['#ffffff'];
game.texts.ButtonsSpinStop.text2.fill = ['#ffffff'];
game.texts.AutoPlayError.style.fill = ['#f59693'];
game.texts.AutoPlaySpin.style.fill = ['#ffffff'];
game.texts.AutoPlayButton.style.fill = ['#adab9f'];
game.texts.AutoPlayButton.style.fillActive = ['#ffffff'];
game.texts.AutoPlayStop.style.fill = ['#ffffff'];
game.texts.AutoPlayInput.style.fill = ['#ffffff'];
game.texts.AutoPlayInputCurrency.style.fill = ['#4b5f1f'];
game.texts.AutoPlayInputCurrency.style.fillActive = ['#fff23c'];
game.texts.QuickPlayHeader.style.fill = ['#fff23c'];

game.texts.GiftPopupCongratulations.style.fill = ['#ffffff'];
game.texts.GiftPopupPress.style.fill = ['#ffed59'];
game.texts.GiftPopupAwarded.style.fill = ['#ffffff'];
game.texts.GiftPopupAwardedText1.style.fill = ['#e4b836'];
game.texts.GiftPopupAwardedText2.style.fill = ['#e4b836'];

game.texts.GiftPopupWonText.style.fill = ['#e4b836'];
game.texts.GiftPopupWonText.style.fontSize = 44;
game.texts.GiftPopupWon.style.fill = ['#ffffff'];
game.texts.GiftPopupWonCurrency.style.fill = ['#d9342f'];
game.texts.GiftPopupWon.style.fontSize = 120;

game.texts.WinCurrency.style.fill = ['#ffde6b'];

game.texts.Win.style.fill = ['#ffffff'];
game.texts.Win.style.fontSize = 32;
game.texts.Win.style.align = 'right'
game.texts.WinCurrency.style.fill = ['#ffffff'];
game.texts.WinCurrency.style.fontSize = 24;

game.texts.FreeSpinPopupCongratulations.style.letterSpacing = 1;
game.texts.FreeSpinPopupPress.style.letterSpacing = 1;
game.texts.FreeSpinPopupAwardedText1.style.letterSpacing = 1;
game.texts.FreeSpinPopupAwardedText2.style.letterSpacing = 1;
game.texts.FreeSpinPopupWonText.style.letterSpacing = 1;
game.texts.FreeSpinPopupWonCurrency.style.letterSpacing = 1;

game.texts.QuickPlayHeader.style.letterSpacing = 1;
game.texts.QuickPlayConfirm.style.letterSpacing = 2;
game.texts.QuickPlayCancel.style.letterSpacing = 2;

if (game.mobile) {
    game.texts.AutoPlaySpin.style.fontSize = 24;
    game.texts.FooterBalance.style.fontSize = 18;
    game.texts.FooterBalance.text1.fontSize = 18;
    game.texts.FooterBalance.text2.fontSize = 15;

    game.texts.FooterWin.text = '{0}\n<text1>{1}</text1> <text2>{2}</text2>';
    game.texts.VerticalFooterWin = {};
    game.texts.VerticalFooterWin.text = '{0}\n<text1>{1}</text1> <text2>{2}</text2>\n\n';
    game.texts.VerticalFooterWin.text1 = {};
    game.texts.VerticalFooterWin.text2 = {};

    game.texts.FooterWin.style.fontSize = 16;
    game.texts.FooterWin.text1.fontSize = 18;
    game.texts.FooterWin.text2.fontSize = 15;
    game.texts.FooterWin.text1.marginTop = 2;
    game.texts.FooterWin.text2.marginTop = 2;

    game.texts.VerticalFooterWin.text1.marginTop = 0;
    game.texts.VerticalFooterWin.text2.marginTop = 0;

    game.texts.FooterBet.style.fontSize = 18;
    game.texts.FooterBet.text1.fontSize = 18;
    game.texts.FooterBet.text2.fontSize = 15;

    game.texts.WinLinesStrips.style.fontSize = 13;

    game.texts.ButtonsBuyBonus.style.fontSize = 15;
    game.texts.ButtonsBuyBonus.text1.fontSize = 18;
    game.texts.ButtonsBuyBonus.text2.fontSize = 12;
    game.texts.ButtonsSpin.style.fontSize = 15;
    game.texts.ButtonsSpin.text1.fontSize = 15;
    game.texts.ButtonsSpin.text2.fontSize = 15;
    game.texts.ButtonsSpinStop.style.fontSize = 15;
    game.texts.ButtonsSpinStop.text1.fontSize = 15;
    game.texts.ButtonsSpinStop.text2.fontSize = 15;

    game.texts.GiftPopupCongratulations.style.fontSize = 32;
    game.texts.GiftPopupPress.style.fontSize = 20;
    game.texts.GiftPopupAwarded.style.fontSize = 100;
    game.texts.GiftPopupAwardedText1.style.fontSize = 33;
    game.texts.GiftPopupAwardedText2.style.fontSize = 33;
    game.texts.GiftPopupWon.style.fontSize = 80;
    game.texts.GiftPopupWonText.style.fontSize = 33;
    game.texts.GiftPopupWonCurrency.style.fontSize = 33;
    game.texts.GiftPopupWonCurrency.style.fontSize = 33;

    game.texts.DoubleTake.style.fontSize = 17;
    game.texts.DoublePrevious.style.fontSize = 15;
    game.texts.DoubleAmount.style.fontSize = 15;
    game.texts.DoubleAmount.text1.fontSize = 15;
    game.texts.DoubleAmount.text2.fontSize = 15;
    game.texts.DoubleToWin.style.fontSize = 15;
    game.texts.DoubleToWin.text1.fontSize = 15;
    game.texts.DoubleToWin.text2.fontSize = 15;

    game.texts.DoubleRed.style.fontSize = 24;
    game.texts.DoubleBlack.style.fontSize = 24;

    game.texts.DoubleText.style.fontSize = 18;

    game.texts.GiftPopupCongratulations.style.fontSize = 31;
    game.texts.GiftPopupPress.style.fontSize = 18;
    game.texts.GiftPopupAwardedText1.style.fontSize = 29;
    game.texts.GiftPopupAwardedText2.style.fontSize = 29;
}

//#endregion

//#region Gift Config

Gift.config.popup.congratulations.y = 280;
Gift.config.popup.awarded.y = 403;
Gift.config.popup.awardedText1.y = 350;
Gift.config.popup.awardedText2.y = 590;
Gift.config.popup.press.y = 690;
Gift.config.popup.popup.x = 370;
Gift.config.popup.popup.y = 30;
Gift.config.popup.container.y = 30;
Gift.config.popup.background.y = -30;

Gift.config.popup.wonText.y = 380;
Gift.config.popup.background.color = 0x030719;

Gift.config.popup.won.y = 440;
Gift.config.popup.wonCurrency.y = 590;

if (game.mobile) {
    Gift.config.popup.popup.x = 75;
    Gift.config.popup.container.y = -38;
    Gift.config.popup.popupContainer.mobile.y = 0;
    Gift.config.popup.popupContainer.mobile.vertical.y = 220;

    Gift.config.popup.background.mobile.vertical.y = -110;
    Gift.config.popup.background.mobile.x = -260;

    Gift.config.popup.congratulations.mobile.y = 230;
    Gift.config.popup.awarded.mobile.y = 320;
    Gift.config.popup.awardedText1.mobile.y = 280;
    Gift.config.popup.awardedText2.mobile.y = 450;
    Gift.config.popup.press.mobile.y = 525;

    Gift.config.popup.wonText.mobile.y = 290;
    Gift.config.popup.won.mobile.y = 350;
    Gift.config.popup.wonCurrency.mobile.y = 440;
}

//#endregion

//#region Win Config

Win.config.totalWin = false;
Win.config.combined = false;
Win.config.background.color = 0x030719;
Win.config.background.x = game.canvas.width.x;
Win.config.background.y = 0;
Win.config.background.mobile.x = game.canvas.width.x - 132;
Win.config.background.mobile.y = -50;
Win.config.background.mobile.vertical.y = -game.canvas.vertical.top;
Win.config.popupContainer.x = -80;
Win.config.popupContainer.y = 120;
Win.config.popupContainer.mobile.x = -380;
Win.config.popupContainer.mobile.y = -100;
Win.config.popupContainer.mobile.vertical.x = -370;
Win.config.popupContainer.mobile.vertical.y = 150;
Win.config.popupContainer.mobile.scale = 0.75;
Win.config.popup.x = 720;
Win.config.popup.y = 30;
Win.config.winContainer.x = 1150;
Win.config.winContainer.y = 590;
Win.config.win.oneLine = true;
Win.config.win.x = 0;
Win.config.win.y = 0;
Win.config.winCurrency.x = 0;
Win.config.winCurrency.y = 10;
Win.config.winImage.allow = false;
Win.config.slot.allow = true;
Win.config.slot.name = 'numbers';
Win.config.slot.scale.x = 1;
Win.config.slot.scale.y = 1;

// Win.config.animations[0].time = 0;
// Win.config.animations[1].time = 0;
// Win.config.animations[1].bet = 0;
// Win.config.animations[0].text.delay = 300;

Win.config.animations[2].bet = 9.99;
Win.config.animations[2].name = 'Nice Win';
Win.config.animations[2].time = 3000;
Win.config.animations[2].text.delay = 0;
Win.config.animations[2].text.y = 0;

Win.config.animations[3].bet = 19.99;
Win.config.animations[3].name = 'Big Win';
Win.config.animations[3].time = 4000;
Win.config.animations[3].text.y = 0;
Win.config.animations[3].text.scale = 1;
Win.config.animations[3].text.delay = 0;
//Win.config.animations[3].delay = 1000;

Win.config.animations[4].bet = 29.99;
Win.config.animations[4].name = 'Super Win';
Win.config.animations[4].time = 5000;
Win.config.animations[4].text.y = 0;
Win.config.animations[4].text.scale = 1;
Win.config.animations[4].text.delay = 0;

Win.config.animations[5].bet = 39.99;
Win.config.animations[5].name = 'Fantastic Win';
Win.config.animations[5].time = 7000;
Win.config.animations[5].text.y = 0;
Win.config.animations[5].text.scale = 1;
Win.config.animations[5].text.delay = 0;

game.texts.Win.style.fill = ['#fff669'];
game.texts.Win.style.fontSize = 35;
game.texts.WinCurrency.style.fill = ['#fff669'];
game.texts.WinCurrency.style.fontSize = 24;

//#endregion

//#region QuickPlay Config

QuickPlay.config.background.color = 0x030719;
QuickPlay.config.popupContainer.mobile.vertical.y = 200;

QuickPlay.config.close.x = 500;
QuickPlay.config.close.y = 20;
QuickPlay.config.confirm.x = 45;
QuickPlay.config.confirm.y = 190;
QuickPlay.config.cancel.x = 45;
QuickPlay.config.cancel.y = 290

QuickPlay.config.background.mobile.x = game.canvas.mobile.width.x;
QuickPlay.config.background.mobile.y = game.canvas.mobile.height.y;
QuickPlay.config.background.mobile.vertical.y = -game.canvas.vertical.top;

//#endregion

//#region GameClass

class GameClass extends SlotClass {
    static config = {
        quickPlayOff: true,

        multiplierContainer: {
            x: 1069,
            y: 620,
            zIndex: 2,
            scale: 0.85,
            animated: true,
            mobile: {
                x: 495,
                y: 315,
                scale: 0.40,
                responsiveX: 0,
                vertical: {
                    x: 506,
                    y: 510,
                    scale: 0.525,
                    responsiveY: 0.5,
                },
            },
        },

        linesBoxContainer: {
            x: 0,
            y: 0,
            zIndex: 2,
            scale: 1,
            animated: true,
            mobile: {
                x: 0,
                y: 0,
                scale: 1,
                responsiveX: 0,
                vertical: {
                    x: 0,
                    y: 0,
                    responsiveY: 0.5,
                },
            },
        },

        background: {
            x: -260,
            y: -160,
            zIndex: 0,
            scale: 0.62,
            align: 'left',
            verticalAlign: 'top',
            animated: true,
            mobile: {
                x: -390,
                y: -398,
                scale: 0.43,
                responsiveX: -1,
                vertical: {
                    x: -390,
                    y: -398,
                    scale: 0.43,
                    responsiveY: 0.5,
                },
            },
        },

        logo: {
            x: 50,
            y: 140,
            zIndex: 4,
            scale: 0.9,
            align: 'left',
            verticalAlign: 'top',
            animated: true,
            mobile: {
                x: 0,
                y: 30,
                scale: 0.5,
                responsiveX: 0,
                vertical: {
                    x: 305,
                    y: 0,
                    scale: 0.6,
                    responsiveY: 0.5,
                },
            },
        },
    }

    logo = null;
    background = null;

    constructor() {
        super();

        this.config = GameClass.config;
        this.gameMultiplier = null;
        this.containerLinesBox = null;
        this.timeOutArray = [];
        this.linesBoxItemsArr = [];
        this.linesBoxItemsArr = [];
        this.wildIndices = [];
        this.wildIndicesIndex = -1;

        this.canvas.soundsDefaultVolume['Win2'] = 0.8;
        this.canvas.soundsDefaultVolume['Win3'] = 0.8;
        this.canvas.soundsDefaultVolume['Win4'] = 0.8;
        this.canvas.soundsDefaultVolume['Win5'] = 0.8;
        this.canvas.soundsDefaultVolume['WinEnd'] = 0.8;
        this.canvas.soundsDefaultVolume['Background'] = 0.6;
    }

    gameInit = () => {
        this.multiplierContainer = this.canvas.createContainer({
            parent: this.canvas.defaultContainer,
            ...this.config.multiplierContainer,
        });

        this.linesBoxContainer = this.canvas.createContainer({
            parent: this.common.container,
            ...this.config.linesBoxContainer,
        });

        this.gameMultiplier = new gameMultiplier();
        this.gameMultiplier.draw(this.multiplierContainer);

        // this.background = this.canvas.spine(`Spine-Background`, {
        //     container: this.canvas.defaultContainer,
        //     ...this.config.background,
        // });

        this.logo = this.canvas.spine(`Spine-Logo`, {
            container: this.canvas.defaultContainer,
            ...this.config.logo
        });
        this.logo.state.setAnimation(0, 'animation', true);
        this.autoPlay.rows[3].container.visible = false;
    }


    getIndicesOfElement(arr, element) {
        let indices = [];
        for (let i = 0; i < arr.length; i++) {
            if (arr[i] === element) {
                indices.push(i);
            }
        }
        return indices;
    }

    findZeroInRow = (arr, rows, columns) => {
        let result = [];

        for (let i = 0; i < rows; i++) {
            let startIndex = i * columns;
            let endIndex = startIndex + columns;
            let row = arr.slice(startIndex, endIndex);

            if (row.includes(0)) {
                result.push(i + 1);
            }
        }

        return result;
    }

    // gameWin = (info) => {
    //     let win = info.win;
    //     let level = slot.win.level(win);
    //     if (win > 0) {
    //         slot.drawWinLinesStrips();
    //     } else {
    //         this.clearWinLinesStrips(true);
    //     }
    // }

    gameLoad = (data, selectedOption = '') => {
        if (this.buttons.isFinishOption(selectedOption)) {
            this.finishOption();
        }
        const elementToFind = 0;
        this.wildIndicesIndex = -1;
        this.wildIndices = this.getIndicesOfElement(slot.dataBoard.Baraban, elementToFind);
    }

    finishOption = () => {
        this.gameMultiplier.hideWin();
        this.clearWinLinesStrips(true);
    }

    allElementsEqual = (array) => {
        return array.every(function (element) {
            return element === array[0];
        });
    }

    // drawWinLinesStrips = () => {
    //     const DELAY = 1000;
    //     if (slot.timeOutArray.length > 0) {
    //         for (let index = 0; index < slot.timeOutArray.length; index++) {
    //             if (slot.timeOutArray[index]) clearTimeout(slot.timeOutArray[index]);
    //         }
    //     }
    //     slot.timeOutArray = [];
        
    //     for (let index = 0; index < slot.dataBoard.WinLinesStrips.length; index++) {
    //         slot.timeOutArray.push(setTimeout(function () {
    //             slot.clearWinLinesStrips();
    //             slot.containerLinesBox = new PIXI.Container();

    //             slot.isScater = slot.dataBoard.WinLinesStrips[index].LineNumber < 0;
    //             let infoLabelLine = slot.canvas.text('WinLinesStrips', {
    //                 container: slot.containerLinesBox,
    //                 x: game.mobile ? -10 : -20,
    //                 y: game.mobile ? 12 : 16,
    //                 zIndex: 4,
    //             });
                
    //             // infoLabelLine.text = slot.isScater ? '' : 'Line ' + (slot.dataBoard.WinLinesStrips[index].LineNumber + 1);
    //             if (slot.isScater) {
    //                 infoLabelLine.text = '';
    //             } else {
    //                 const lineNumber = slot.dataBoard.WinLinesStrips[index].LineNumber + 1;
    //                 infoLabelLine.text = 'Line ' + lineNumber;
    //             }

    //             slot.linesBoxItemsArr.push(infoLabelLine);
    //             let symbolWidth = game.mobile ? 31 : 45;

    //             let scaterX = slot.isScater ? 0 : game.mobile ?
    //                 ((slot.dataBoard.WinLinesStrips[index].StripCount - 3) * symbolWidth) + 90 :
    //                 ((slot.dataBoard.WinLinesStrips[index].StripCount - 3) * symbolWidth) + 136;

    //             slot.linesBoxContainer.addChild(slot.containerLinesBox);

    //             slot.container = new PIXI.Container();
    //             slot.containerLinesBox.addChild(slot.container);

    //             slot.lastWinLinesStrip = 0;
                
    //             if (!slot.dataBoard.WinLinesStrips[index]) return;
    //             let symbolIndex = slot.dataBoard.WinLinesStrips[index].Strip;

    //             for (let indexes = 0; indexes < slot.dataBoard.WinLinesStrips[index].StripCount; indexes++) {
    //                 let item = slot.canvas.image(`Lines${symbolIndex}`, {
    //                     container: slot.container,
    //                     x: scaterX - (symbolWidth * indexes),
    //                     y: game.mobile ? 0 : -2,
    //                     zIndex: 2,
    //                 });
    //                 slot.linesBoxItemsArr.push(item);
    //                 if (indexes === slot.dataBoard.WinLinesStrips[index].StripCount - 1) slot.lastWinLinesStrip = item.x;
    //             }

    //             let infoLabel = slot.canvas.text('WinLinesStrips', {
    //                 container: slot.containerLinesBox,
    //                 x: game.mobile ? scaterX + symbolWidth + 10 : scaterX + symbolWidth + 18,
    //                 y: game.mobile ? 12 : 16,
    //                 zIndex: 3,
    //             });

    //             slot.linesBoxItemsArr.push(infoLabel);

    //             let winLinesStrips = slot.dataBoard.WinLinesStrips[index].Win * slot.info.chipCoef;
    //             let symbolPricePerLine = winLinesStrips;
    //             let winLinesStripsSum = symbolPricePerLine * slot.dataBoard.Multiplier;

    //             infoLabel.text =
    //                 slot.canvas.formatNumber(symbolPricePerLine) +
    //                 ' x ' + slot.dataBoard.Multiplier +
    //                 ' = ' + slot.canvas.formatNumber(winLinesStripsSum) + ' ' + currency;

    //             if (slot.dataBoard.WinLinesStrips.length > 1 && index === slot.dataBoard.WinLinesStrips.length - 1) {
    //                 slot.timeOutArray.push(setTimeout(function () {
    //                     slot.drawWinLinesStrips();
    //                 }, DELAY))
    //             }
    //             slot.linesBoxItemsArr.push(slot.container);
    //             slot.linesBoxItemsArr.push(slot.containerLinesBox);

    //             slot.containerLinesBox.x =
    //                 slot.canvas.width / 2 -
    //                 slot.containerLinesBox.width / 2 -
    //                 slot.canvas.padding.left - (game.mobile ? slot.canvas.vertical ? -245 : 220 : 705) + (slot.isScater ? Math.abs(slot.lastWinLinesStrip) : 0);

    //             slot.containerLinesBox.y = game.mobile ? slot.canvas.vertical ? 898 : -48 : -35;

    //         }, index * DELAY))
    //     }
    // }

    clearWinLinesStrips = (clear = false) => {
        if (clear) {
            if (slot.timeOutArray.length > 0) {
                for (let index = 0; index < slot.timeOutArray.length; index++) {
                    if (slot.timeOutArray[index]) clearTimeout(slot.timeOutArray[index]);
                }
            }
            slot.timeOutArray = [];
        }

        for (let index = 0; index < this.linesBoxItemsArr.length; index++) {
            if (this.linesBoxItemsArr[index]) {
                this.linesBoxItemsArr[index].destroy();
                this.linesBoxItemsArr[index] = null;
            }
        }

        if (this.containerLinesBox) {
            this.containerLinesBox.destroy();
            this.containerLinesBox = null;
        }
    }

    beforeLoadBoxes = () => {
        slot.canvas.playSound(24, 'BoxReelStopFast', { loop: false });
        //slot.canvas.playSound(24, 'ObjectMove', { loop: false });
        slot.gameMultiplier.drawWheelRotationStart();
    }

    gameSpin = () => {
        slot.gameMultiplier.drawWheelRotationStop(slot.dataBoard.Multiplier);

        this.clearWinLinesStrips(true);
    }

    gameStop = () => {
        slot.gameMultiplier.spinStop();
    }

    gameSpinStop = () => {
        //&& slot.notEnoughBalanceView == false ეს დაემატა იმისთვის, რომ თუ არ აქვს საკმარისი თანხა ცეცხლი არ უნდა დაიხატოს
        if (slot.dataBoard.UserWin > 0 && slot.notEnoughBalanceView == false) {
            slot.gameMultiplier.showWin();
        }
    }

    gameResize = () => {
        this.canvas.itemResponsive(this.logo, this.config.logo);
        this.canvas.itemResponsive(this.background, this.config.background);
        this.canvas.itemResponsive(this.linesBoxContainer, this.config.linesBoxContainer);
        this.canvas.itemResponsive(this.multiplierContainer, this.config.multiplierContainer);

        slot.gameMultiplier.resize();
        if (slot.containerLinesBox) {
            slot.containerLinesBox.x =
                slot.canvas.width / 2 -
                slot.containerLinesBox.width / 2 -
                slot.canvas.padding.left - (game.mobile ? slot.canvas.vertical ? -245 : 220 : 705) + (slot.isScater ? Math.abs(slot.lastWinLinesStrip) : 0);

            slot.containerLinesBox.y = game.mobile ? slot.canvas.vertical ? 680 : -48 : -60;
        }
    }

    gameNotEnoughBalance = () => {
        this.gameMultiplier.hideWin();
        slot.gameMultiplier.drawWheelRotationStop(5);
    }
}

//#endregion

//#region GameMultiplier

let gameMultiplier = function () {
    let info = {
        container: null,
        background: null,
        wheelNumbers: null,
        wheelNumbersId: null,
        wheelNumbersBlur: null,
        wheelNumbersBlurId: null,
        wheelNumbersLight: null,
        wheelNumbersLightId: null,
        wheelNumbersLightBlur: null,
        spinCount: 0,
        parentContainer: null,
        wheelBackgroundContainer: null,
        wheelScale: null,
        fireAnimation: null,
        fireAnimationFirst: null,
        fireAnimationSecondf: null,
    };
    this.info = info;

    this.numbers = [];
    this.numbersLight = [];
    this.spinRotationTime = 1700;
    this.duration = 2000;
    this.speed = 0.5;
    this.turboSpeed = 0.1;
    this.wheels = ['wheelNumbers', 'wheelNumbersLight'];
    this.blurTimeout = {
        'wheelNumbers': null,
        'wheelNumbersLight': null,
    };

    this.draw = function (parentContainer) {
        let scale = game.mobile ? 0.49 : 1;
        this.info.wheelScale = scale;

        this.info.parentContainer = parentContainer;

        let numberContainer = slot.canvas.createContainer({
            parent: parentContainer,
            x: 0,
            y: game.mobile ? -190 : -60,
            zIndex: 2
        });

        let container = slot.canvas.createContainer({
            parent: numberContainer,
            animated: true,
            x: 0,
            y: 0,
            zIndex: 1
        });
        container.pivot.x = 1164 / 2;
        container.pivot.y = 1164 / 2;

        let numbers = slot.canvas.image('MultiplierNumbers', {
            container: container,
            x: 0,
            y: 0,
            zIndex: 2,
        });

        numberContainer.mask = drawMask(game.mobile ? [207, 237, 349, 114, 514, 45, 567, 232, 732, 226, 788, 36, 950, 101, 1112, 232] : [202, 367, 305, 269, 417, 198, 516, 161, 581, 367, 738, 367, 801, 161, 918, 204, 1015, 268, 1124, 368, 1037, 368, 273, 367], parentContainer);

        let numberLightContainer = slot.canvas.createContainer({
            parent: parentContainer,
            x: 0,
            y: game.mobile ? -190 : -60,
            zIndex: 4
        });

        let light = slot.canvas.createContainer({
            parent: numberLightContainer,
            animated: true,
            x: 0,
            y: 0,
            zIndex: 1
        });

        light.pivot.x = 1164 / 2;
        light.pivot.y = 1164 / 2;

        slot.canvas.image('MultiplierLight', {
            container: light,
            x: 0,
            y: 0,
            zIndex: 2,
        });

        numberLightContainer.mask = drawMask(game.mobile ? [545, 45, 657, 20, 760, 45, 716, 222, 590, 222] : [543, 170, 657, 145, 773, 170, 720, 358, 592, 358], parentContainer);

        this.wheelBackgroundContainer = slot.canvas.image('MultiplierBackground', {
            container: parentContainer,
            x: game.mobile ? -630 : -1320 / 2,
            y: game.mobile ? -780 : -1320 / 2,
            scale: game.mobile ? 1.5 : 1,
            zIndex: 1,
        });

        info.fireAnimation = slot.canvas.spine('Spine-Multiplier', {
            container: parentContainer,
            zIndex: 39,
            scale: scale,
            visible: false
        });
        info.fireAnimationFirst = slot.canvas.spine('Spine-Multiplier', {
            container: parentContainer,
            zIndex: 39,
            scale: scale,
            visible: false
        });
        info.fireAnimationSecond = slot.canvas.spine('Spine-Multiplier', {
            container: parentContainer,
            zIndex: 1,
            scale: scale,
            visible: false
        });

        info.fireAnimation.x = info.fireAnimationFirst.x = info.fireAnimationSecond.x = game.mobile ? -1100 : -1105;
        info.fireAnimation.y = info.fireAnimationFirst.y = info.fireAnimationSecond.y = -620;
        info.fireAnimation.scale.x = info.fireAnimationFirst.scale.x = info.fireAnimationSecond.scale.x = 1;
        info.fireAnimation.scale.y = info.fireAnimationFirst.scale.y = info.fireAnimationSecond.scale.y = 1;

        info.wheelNumbers = container;
        info.wheelNumbersLight = light;
        info.container = container;
    };

    let drawMask = function (coords, container) {
        let mask = new PIXI.Graphics();
        container.addChild(mask);
        mask.x = -1320 / 2;
        mask.y = -1520 / 2;
        mask.lineStyle(0);
        mask.clear();
        mask.beginFill(0x8bc5ff, 0.9);

        for (let i = 0; i < coords.length / 2; i++) {
            if (i === 0) {
                mask.moveTo(coords[2 * i], coords[2 * i + 1]);
            } else {
                mask.lineTo(coords[2 * i], coords[2 * i + 1]);
            }
        }
        mask.endFill();
        return mask;
    };

    this.drawWheelRotationStart = function () {
        let parent = this;
        let delay = game.mobile ? 0 : 100;
        let startRotation = 0;
        let startDuration = 200;
        let duration = this.duration * (slot.quickPlay.turbo ? this.turboSpeed : this.speed);
        let rotation = this.info.wheelNumbers.rotation;


        let ease = 'easeInOutBackCustomLight';
        let loop = true;

        //Double fire position for Mobile
        if (game.mobile && info.fireAnimation) {
            info.fireAnimation.x = info.fireAnimationFirst.x = info.fireAnimationSecond.x = -1110;
            info.fireAnimation.y = info.fireAnimationFirst.y = info.fireAnimationSecond.y = -755;
        }

        if (this.info.fireAnimation) {
            let parent = this;
            parent.info.fireAnimation.state.clearListeners();
            parent.info.fireAnimationFirst.state.clearListeners();
            parent.info.fireAnimationSecond.state.clearListeners();
            parent.info.fireAnimation.visible = false;
            parent.info.fireAnimationFirst.visible = false;
            parent.info.fireAnimationSecond.visible = false;
        }

        for (let wheelIndex of this.wheels) {
            let wheel = this.info[wheelIndex];
            let wheelAnimate = this.info[`${wheelIndex}Id`];
            if (wheel._animates[wheelAnimate]) {
                wheel.animateRemoveAll();
                wheelAnimate = null;
            }

            wheelAnimate = wheel.animate({
                rotation: rotation - startRotation
            }, {
                delay: delay,
                duration: startDuration,
                ease: ease,
            });
            wheel.addAnimate(wheelAnimate, {
                rotation: rotation - startRotation + 2 * Math.PI
            }, {
                duration: duration,
                ease: 'linear',
                loop: loop,
            });

            this.info[`${wheelIndex}Id`] = wheelAnimate;
        }
    }

    this.drawWheelRotationStop = function (index) {
        if (index < 1 || index > 5) return;

        let parent = this;
        let wheelAnglesArray = [
            {},
            ((Math.PI / 14) * 3) * 2,
            ((Math.PI / 14) * 5) * 2,
            ((Math.PI / 14) * 2) * 2,
            ((Math.PI / 14) * 4) * 2,
            (Math.PI / 14) * 2
        ];

        let duration = this.duration * (slot.quickPlay.turbo ? this.turboSpeed : this.speed);
        let rotation = this.info.wheelNumbers.rotation;
        let rotations = parseInt(rotation / (2 * Math.PI)) + 1;
        let stopRotation = rotations * (2 * Math.PI) + wheelAnglesArray[index];
        let stopDuration = (stopRotation - rotation) * duration / (2 * Math.PI);


        for (let wheelIndex of this.wheels) {
            let wheel = this.info[wheelIndex];
            let wheelAnimate = this.info[`${wheelIndex}Id`];

            if (wheel._animates[wheelAnimate]) {
                wheel.animateRemoveAll();
                wheelAnimate = null;
            }

            wheelAnimate = wheel.animate({
                rotation: stopRotation
            }, {
                duration: stopDuration,
                ease: 'easeOutBackCustomLight',
            });
            this.info[`${wheelIndex}Id`] = wheelAnimate;
        }
    }

    this.spinStop = function () {
        for (let wheelIndex of this.wheels) {
            let wheel = this.info[wheelIndex];
            let wheelAnimate = this.info[`${wheelIndex}Id`];

            for (let animateId in wheel._animates) {
                let time = wheel._animates[animateId].time;
                let duration = wheel._animates[animateId].options.duration;
                if (time < duration - 500) {
                    slot.canvas.stopSound(24);
                    wheel._animates[animateId].time = duration - 300;
                }
            }
        }
    };

    this.showWin = function () {
        let parent = this;
        slot.canvas.playSound(7, 'WinMultiplier', { loop: false });

        parent.info.fireAnimation.state.timeScale = 1;
        parent.info.fireAnimationFirst.state.timeScale = 1;
        parent.info.fireAnimationSecond.state.timeScale = 1;
        parent.info.fireAnimation.visible = true;
        parent.info.fireAnimationFirst.visible = true;
        parent.info.fireAnimationSecond.visible = true;
        parent.info.fireAnimation.state.setAnimation(0, 'charchos qvemo risxvs zemo cecxli start', false);
        parent.info.fireAnimationFirst.state.setAnimation(0, 'charcho cecxli start', false);
        parent.info.fireAnimationSecond.state.setAnimation(0, 'back fire start', false);

        parent.info.fireAnimation.state.addListener({
            complete: function (track, event) {
                parent.info.fireAnimation.state.setAnimation(0, 'charchos qvemo risxvs zemo cecxli loop', true);
                parent.info.fireAnimationFirst.state.setAnimation(0, 'charcho cecxli loop', true);
                parent.info.fireAnimationSecond.state.setAnimation(0, 'back fire loop', true);
            }
        });
    };

    this.hideWin = function () {
        if (this.info.fireAnimation) {
            let parent = this;
            this.info.fireAnimation.state.clearListeners();
            parent.info.fireAnimation.visible = false;
            this.info.fireAnimationFirst.state.clearListeners();
            parent.info.fireAnimationFirst.visible = false;
            this.info.fireAnimationSecond.state.clearListeners();
            parent.info.fireAnimationSecond.visible = false;
        }
    };

    this.resize = function () {
        if (game.mobile) {
            
        }
    }

    this.getRandom = function (min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    };
};

//#endregion

//#region Init

// Exclude unused Buy Feature resources: the official M40 title has no such feature.
for(const [key,asset]of Object.entries(game.images))if(asset.url?.startsWith('BuyFeature/'))delete game.images[key];
let slot = new GameClass();

//#endregion
