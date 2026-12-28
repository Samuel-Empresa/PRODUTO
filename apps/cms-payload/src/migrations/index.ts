import * as migration_20261228_050808_inicial from './20261228_050808_inicial';

export const migrations = [
  {
    up: migration_20261228_050808_inicial.up,
    down: migration_20261228_050808_inicial.down,
    name: '20261228_050808_inicial'
  },
];
