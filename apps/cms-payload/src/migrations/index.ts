import * as migration_20261228_050808_inicial from './20261228_050808_inicial';
import * as migration_20261229_011205_correcao_painel from './20261229_011205_correcao_painel';

export const migrations = [
  {
    up: migration_20261228_050808_inicial.up,
    down: migration_20261228_050808_inicial.down,
    name: '20261228_050808_inicial',
  },
  {
    up: migration_20261229_011205_correcao_painel.up,
    down: migration_20261229_011205_correcao_painel.down,
    name: '20261229_011205_correcao_painel'
  },
];
