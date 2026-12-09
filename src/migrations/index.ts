import * as migration_20261209_101516_g0_initial from './20261209_101516_g0_initial';
import * as migration_20261209_103110_s1_t1_isolation_and_provenance from './20261209_103110_s1_t1_isolation_and_provenance';

export const migrations = [
  {
    up: migration_20261209_101516_g0_initial.up,
    down: migration_20261209_101516_g0_initial.down,
    name: '20261209_101516_g0_initial',
  },
  {
    up: migration_20261209_103110_s1_t1_isolation_and_provenance.up,
    down: migration_20261209_103110_s1_t1_isolation_and_provenance.down,
    name: '20261209_103110_s1_t1_isolation_and_provenance'
  },
];
