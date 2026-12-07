CREATE TRIGGER IF NOT EXISTS vs_stock_move_guard_v2 BEFORE INSERT ON vs_stock_moves BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM vs_stock WHERE id=NEW.stock_id AND tenant_id=NEW.tenant_id) THEN RAISE(ABORT,'stock missing') END;
 SELECT CASE WHEN NEW.kind IN ('riserva','rilascio','consumo') AND NOT EXISTS(SELECT 1 FROM vs_jobs WHERE id=NEW.job_id AND tenant_id=NEW.tenant_id AND (NEW.kind='rilascio' OR status NOT IN ('completata','annullata'))) THEN RAISE(ABORT,'job invalid') END;
 SELECT CASE WHEN NEW.kind IN ('scarico','riserva') AND NEW.qty > COALESCE((SELECT SUM(CASE kind WHEN 'carico' THEN qty WHEN 'scarico' THEN -qty WHEN 'riserva' THEN -qty WHEN 'rilascio' THEN qty ELSE 0 END) FROM vs_stock_moves WHERE tenant_id=NEW.tenant_id AND stock_id=NEW.stock_id),0) THEN RAISE(ABORT,'stock insufficient') END;
 SELECT CASE WHEN NEW.kind IN ('rilascio','consumo') AND NEW.qty > COALESCE((SELECT SUM(CASE kind WHEN 'riserva' THEN qty WHEN 'rilascio' THEN -qty WHEN 'consumo' THEN -qty ELSE 0 END) FROM vs_stock_moves WHERE tenant_id=NEW.tenant_id AND stock_id=NEW.stock_id AND job_id=NEW.job_id),0) THEN RAISE(ABORT,'reservation insufficient') END;
END;;
DROP TRIGGER IF EXISTS vs_stock_move_guard;
