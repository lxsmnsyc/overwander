import { TrailPartner } from '../../../../data/overworld/dungeon-trail';
import createPartner from '../create';

export default createPartner(TrailPartner.Marley, {
  name: 'partner_marley',
  greet: 'partner_marley_greet',
  again: 'partner_marley_again',
  heal: 'partner_marley_heal',
});
