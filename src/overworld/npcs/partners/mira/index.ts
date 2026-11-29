import { TrailPartner } from '../../../../data/overworld/dungeon-trail';
import createPartner from '../create';

export default createPartner(TrailPartner.Mira, {
  name: 'partner_mira',
  greet: 'partner_mira_greet',
  again: 'partner_mira_again',
  heal: 'partner_mira_heal',
});
