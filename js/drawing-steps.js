// The guides use the paper's coordinate system. The guide never touches the ink.
const arch = (r) => 'M' + (512 - r) + ' 580 a' + r + ' ' + r + ' 0 0 1 ' + (r * 2) + ' 0';
export const lessons = {
  Fish: [
    ['Draw a big oval.', 'M310 384a280 180 0 1 0 560 0a280 180 0 1 0 -560 0Z'],
    ['Add a triangle tail.', 'M310 384L135 250V518Z'],
    ['Give your fish an eye.', 'M700 335a26 26 0 1 0 52 0a26 26 0 1 0 -52 0Z'],
    [
      'Blow three bubbles.',
      'M880 248a30 30 0 1 0 60 0a30 30 0 1 0 -60 0Z M816 157a24 24 0 1 0 48 0a24 24 0 1 0 -48 0Z M907 95a18 18 0 1 0 36 0a18 18 0 1 0 -36 0Z',
    ],
  ],
  House: [
    ['Start with a box.', 'M265 310H759V650H265Z'],
    ['Put a roof on top.', 'M195 310L512 85L829 310Z'],
    ['Draw a tall door.', 'M450 650V440H574V650'],
    ['Add two windows.', 'M310 388H405V490H310Z M619 388H714V490H619Z'],
  ],
  Star: [
    ['Start at the top point.', 'M512 68L605 276L837 302'],
    ['Draw the right arm.', 'M837 302L663 457L713 684'],
    ['Join the bottom points.', 'M713 684L512 566L311 684'],
    ['Draw the left arm.', 'M311 684L361 457L187 302'],
    ['Join the star at the top.', 'M187 302L419 276L512 68'],
  ],
  Rainbow: [
    ['Make a big arch.', arch(406)],
    ['Try orange underneath.', arch(348)],
    ['Add a sunny yellow curve.', arch(290)],
    ['Make a smaller green arch.', arch(232)],
    ['Finish with a blue arch.', arch(174)],
  ],
};
