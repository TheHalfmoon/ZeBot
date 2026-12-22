-- Version 2: a compensation cancelled before it was sent does not prevent a new
-- compensation for the same action. Databases created with the first version of
-- 001.sql have the earlier index, which covered every compensation row.
DROP INDEX IF EXISTS effect_compensation_once;
CREATE UNIQUE INDEX effect_compensation_once ON effect(compensates)
  WHERE kind = 'compensation' AND NOT (state = 'cancelled' AND attempt = 0);
