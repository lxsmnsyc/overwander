import { TrailPartner } from '../../../../data/overworld/dungeon-trail';
import createPartner from '../create';

export default createPartner(TrailPartner.Riley, {
  name: 'partner_riley',
  greet: 'partner_riley_greet',
  again: 'partner_riley_again',
  heal: 'partner_riley_heal',
});
