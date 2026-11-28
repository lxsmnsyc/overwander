import { TrailPartner } from '../../../../data/overworld/dungeon-trail';
import createPartner from '../create';

export default createPartner(TrailPartner.Buck, {
  name: 'partner_buck',
  greet: 'partner_buck_greet',
  again: 'partner_buck_again',
  heal: 'partner_buck_heal',
});
