import { TrailPartner } from '../../../../data/overworld/dungeon-trail';
import createPartner from '../create';

export default createPartner(TrailPartner.Cheryl, {
  name: 'partner_cheryl',
  greet: 'partner_cheryl_greet',
  again: 'partner_cheryl_again',
  heal: 'partner_cheryl_heal',
});
