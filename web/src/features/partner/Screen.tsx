import { FLAGS } from '../../shared/flags/flags';
import LivePartners from '../partners/LivePartners';
import { PrototypePartners } from '../partners/Screen';

/**
 * Partner screen (owner request 2026-11-29): pandits, shops and vendors apply here and wait for
 * staff approval. It is the same approved-by-staff flow as volunteers (ADR 0019), with the kind of
 * partner chosen instead of the volunteer switch.
 */
export default function PartnerScreen() {
  return FLAGS.partners ? (
    <LivePartners audience="partner" />
  ) : (
    <PrototypePartners role="partner" />
  );
}
