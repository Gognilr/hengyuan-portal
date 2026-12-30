import * as migration_20261209_101516_g0_initial from './20261209_101516_g0_initial';
import * as migration_20261209_103110_s1_t1_isolation_and_provenance from './20261209_103110_s1_t1_isolation_and_provenance';
import * as migration_20261209_104812_x1_claim_and_selection from './20261209_104812_x1_claim_and_selection';
import * as migration_20261215_092843_e2_scope_and_builder from './20261215_092843_e2_scope_and_builder';
import * as migration_20261215_095102_e789_industry_read from './20261215_095102_e789_industry_read';

import * as accountAccess from './20261226_121900_qy06_account_access';
import * as siteOwnership from './20261226_124400_qy07_site_ownership';
import * as sitePreferences from './20261226_130300_qy08_site_preferences';
import * as siteImages from './20261226_134000_qy10_site_images';
import * as workbench from './20261226_141500_qy12_workbench';
import * as brandFiling from './20261226_143400_qy13_brand_filing';
import * as channels from './20261226_150500_qy14_site_channels';

import * as navigation from './20261226_155600_qy16_navigation';
import * as originals from './20261226_164000_qy18_originals';
import * as enterprise from './20261226_171000_qy19_enterprise';
import * as delivery from './20261226_174000_qy20_delivery';
import * as intake from './20261226_181000_qy21_intake';
import * as recruitment from './20261226_184000_qy22_recruitment';
import * as publication from './20261226_193000_qy26_publication';
import * as news from './20261226_201500_qy27_news';
import * as schedules from './20261226_204000_qy28_schedules';
import * as catalog from './20261227_003200_qy32_catalog';
import * as technical from './20261227_003300_qy33_technical';
import * as market from './20261227_003400_qy34_market';
import * as protectedIntake from './20261227_003500_qy35_protected_intake';
import * as discovery from './20261227_003600_qy36_discovery';
import * as assistConfig from './20261227_003700_qy37_assist_config';
import * as editions from './20261227_004500_qy45_editions';
import * as projects from './20261227_004600_qy46_projects';
import * as domains from './20261227_004700_qy47_domains';

import * as productShowcase from './20261230_100000_product_showcase'
import * as inquiryAddress from './20261230_102000_inquiry_address'
import * as pageShowcase from './20261230_101000_page_showcase'

export const migrations = [
  {
    up: migration_20261209_101516_g0_initial.up,
    down: migration_20261209_101516_g0_initial.down,
    name: '20261209_101516_g0_initial',
  },
  {
    up: migration_20261209_103110_s1_t1_isolation_and_provenance.up,
    down: migration_20261209_103110_s1_t1_isolation_and_provenance.down,
    name: '20261209_103110_s1_t1_isolation_and_provenance',
  },
  {
    up: migration_20261209_104812_x1_claim_and_selection.up,
    down: migration_20261209_104812_x1_claim_and_selection.down,
    name: '20261209_104812_x1_claim_and_selection',
  },
  {
    up: migration_20261215_092843_e2_scope_and_builder.up,
    down: migration_20261215_092843_e2_scope_and_builder.down,
    name: '20261215_092843_e2_scope_and_builder',
  },
  {
    up: migration_20261215_095102_e789_industry_read.up,
    down: migration_20261215_095102_e789_industry_read.down,
    name: '20261215_095102_e789_industry_read'
  },
  { up: accountAccess.up, down: accountAccess.down, name: '20261226_121900_qy06_account_access' },
  { up: siteOwnership.up, down: siteOwnership.down, name: '20261226_124400_qy07_site_ownership' },
  { up: sitePreferences.up, down: sitePreferences.down, name: '20261226_130300_qy08_site_preferences' },
  { up: siteImages.up, down: siteImages.down, name: '20261226_134000_qy10_site_images' },
  { up: workbench.up, down: workbench.down, name: '20261226_141500_qy12_workbench' },
  { up: brandFiling.up, down: brandFiling.down, name: '20261226_143400_qy13_brand_filing' },
  { up: channels.up, down: channels.down, name: '20261226_150500_qy14_site_channels' },
  { up: navigation.up, down: navigation.down, name: '20261226_155600_qy16_navigation' },
  { up: originals.up, down: originals.down, name: '20261226_164000_qy18_originals' },
  { up: enterprise.up, down: enterprise.down, name: '20261226_171000_qy19_enterprise' },
  { up: delivery.up, down: delivery.down, name: '20261226_174000_qy20_delivery' },
  { up: intake.up, down: intake.down, name: '20261226_181000_qy21_intake' },
  { up: recruitment.up, down: recruitment.down, name: '20261226_184000_qy22_recruitment' },
  { up: publication.up, down: publication.down, name: '20261226_193000_qy26_publication' },
  { up: news.up, down: news.down, name: '20261226_201500_qy27_news' },
  { up: schedules.up, down: schedules.down, name: '20261226_204000_qy28_schedules' },
  { up: catalog.up, down: catalog.down, name: '20261227_003200_qy32_catalog' },
  { up: technical.up, down: technical.down, name: '20261227_003300_qy33_technical' },
  { up: market.up, down: market.down, name: '20261227_003400_qy34_market' },
  { up: protectedIntake.up, down: protectedIntake.down, name: '20261227_003500_qy35_protected_intake' },
  { up: discovery.up, down: discovery.down, name: '20261227_003600_qy36_discovery' },
  { up: assistConfig.up, down: assistConfig.down, name: '20261227_003700_qy37_assist_config' },
  { up: editions.up, down: editions.down, name: '20261227_004500_qy45_editions' },
  { up: projects.up, down: projects.down, name: '20261227_004600_qy46_projects' },
  { up: domains.up, down: domains.down, name: '20261227_004700_qy47_domains' },
  { up: productShowcase.up, down: productShowcase.down, name: '20261230_100000_product_showcase' },
  { up: pageShowcase.up, down: pageShowcase.down, name: '20261230_101000_page_showcase' },
  { up: inquiryAddress.up, down: inquiryAddress.down, name: '20261230_102000_inquiry_address' },
];
