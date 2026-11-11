const { getConfig, publicConfig } = require('../lib/config');
const { computeState, buildCycleDays, getTodayISO, isValidISODate } = require('../lib/cycle');
const { getRow, updateRow } = require('../lib/store');
const { requireAccessCode } = require('../lib/auth');
const { serverError, methodNotAllowed } = require('../lib/http');
const { now } = require('../lib/clock');

const ACTIONS = ['update_pack_start'];

module.exports = async function handler(req, res) {
  if (!requireAccessCode(req, res)) return;

  try {
    const config = getConfig();
    const todayISO = getTodayISO(config, now());

    if (req.method === 'GET') {
      const row = await getRow();
      if (!row) {
        res.status(200).json({ onboarded: false, config: publicConfig(config) });
        return;
      }

      const state = computeState(row.pack_start_date, row.pack_number_in_box, todayISO, config);
      const days = buildCycleDays(state.effectivePackStartDate, state.cycleDay, config);

      res.status(200).json({
        onboarded: true,
        ...state,
        hasPushSubscription: !!row.push_subscription,
        days,
        config: publicConfig(config),
      });
      return;
    }

    if (req.method === 'POST') {
      const { action, packStartDate, packNumberInBox } = req.body || {};

      if (!ACTIONS.includes(action)) {
        res.status(400).json({ error: 'action inconnue' });
        return;
      }

      const row = await getRow();
      if (!row) {
        // Sans cette vérification, la mise à jour d'une ligne absente passait pour un succès
        res.status(409).json({ error: "Le suivi n'est pas encore configuré" });
        return;
      }

      // update_pack_start
      if (!isValidISODate(packStartDate)) {
        res.status(400).json({ error: 'packStartDate doit être une date au format AAAA-MM-JJ' });
        return;
      }
      if (!Number.isInteger(packNumberInBox) || packNumberInBox < 1 || packNumberInBox > config.packsPerBox) {
        res.status(400).json({ error: `packNumberInBox doit être un entier entre 1 et ${config.packsPerBox}` });
        return;
      }
      await updateRow({ pack_start_date: packStartDate, pack_number_in_box: packNumberInBox });
      res.status(200).json({ ok: true });
      return;
    }

    methodNotAllowed(res);
  } catch (err) {
    serverError(res, 'state', err);
  }
};
