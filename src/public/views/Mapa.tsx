import { useMemo, useState } from 'react';
import { byDistance, useLayers, type Item, type LayerId } from '../data';
import { LoadError, Skeleton } from '../design/ui';
import { ItemList } from '../ItemList';
import { ReviewedStatus } from '../ReviewedStatus';
import { useOnlineStatus } from '../../components/PWAInstallButton';
import { MapPanel, useMapMode } from '../MapPanel';
import { PlaceFilter } from '../PlaceFilter';
import type { Near } from '../PublicApp';
import { resolveDataSaverActive } from '../../lib/dataSaver';
import { ECUADOR_PROVINCES } from '../../types/sitedeck';

const NO_POINT = 'No tenemos su punto exacto en el mapa. Búscalos por ciudad y provincia.';
const LAYERS: { id: LayerId; label: string; note: string; empty: string }[] = [
  { id: 'vias', label: 'Vías afectadas', note: 'Una vía puede abrirse o cerrarse en cualquier momento. Confirma antes de viajar.', empty: 'No tenemos vías cerradas registradas aquí. Confirma antes de viajar.' },
  { id: 'alertas', label: 'Alertas', note: 'Cubren zonas amplias, no un punto exacto.', empty: 'No tenemos alertas registradas aquí.' },
  { id: 'albergues', label: 'Albergues', note: 'No sabemos si todavía hay espacio.', empty: 'No tenemos albergues confirmados aquí.' },
  { id: 'centros', label: 'Centros de donación', note: '', empty: 'No tenemos centros en esta provincia.' },
  { id: 'necesidades', label: 'Lo que se necesita', note: '', empty: 'No tenemos pedidos registrados aquí.' },
];

function Legend() {
  return (
    <ul className="pub-legend" aria-label="Qué significa cada punto">
      <li><span className="pub-pin pub-pin--closed" aria-hidden="true">×</span> Cerrada</li>
      <li><span className="pub-pin pub-pin--trouble" aria-hidden="true">!</span> Con problemas</li>
    </ul>
  );
}

/** Con un botón y no un enlace: el # ya dice en qué página está. */
function toList() {
  const list = document.getElementById('mapa-lista');
  list?.focus({ preventScroll: true });
  list?.scrollIntoView({ block: 'start' });
}

export default function Mapa({ near, initial }: { near: Near; initial: LayerId }) {
  const layers = useLayers();
  const mapMode = useMapMode();
  const online = useOnlineStatus();
  const [active, setActive] = useState(initial);
  const [province, setProvince] = useState('');
  const [selected, setSelected] = useState<string | null>(null);

  const inPlace = (items: Item[]) => (province ? items.filter((i) => i.provinces.includes(province)) : items);
  const spec = LAYERS.find((l) => l.id === active)!;
  const layer = layers[active];
  const { items: all, failed, retry } = layer;
  const reviewed = active === 'albergues' || active === 'necesidades';
  const fallback = reviewed && (!online || !!layer.fromCache || failed);
  const mode = reviewed && !online ? 'none' : mapMode;
  const sorted = useMemo(
    () => {
      const here = all && province ? all.filter((i) => i.provinces.includes(province)) : all;
      return here && near.at ? byDistance(here, near.at) : here;
    },
    [all, province, near.at]
  );
  const hasPoints = !!sorted?.some((i) => i.point);
  const offMap = hasPoints ? sorted!.filter((i) => !i.point).length : 0;
  const closed = active === 'vias' ? sorted?.filter((i) => i.state?.tone === 'danger').length ?? 0 : 0;
  const rest = (sorted?.length ?? 0) - closed;
  const hiddenClosed = active === 'vias' && hasPoints ? sorted!.filter((i) => !i.point && i.state?.tone === 'danger').length : 0;
  const notice = offMap > 0 && (
    <p className="pub-map__missing">
      <strong>
        {offMap} de {sorted!.length} no {offMap === 1 ? 'sale' : 'salen'} en el mapa{hiddenClosed > 0 && ` (${hiddenClosed} ${hiddenClosed === 1 ? 'cerrada' : 'cerradas'})`}.
      </strong>{' '}
      <button type="button" className="pub-link" onClick={toList}>Mira la lista</button>
    </p>
  );

  const map = (
    <MapPanel
      mode={mode}
      items={sorted ?? []}
      fit={near.at ? 5 : undefined}
      province={province}
      from={near.at}
      selected={selected}
      onSelect={setSelected}
      label={`Mapa: ${spec.label.toLowerCase()}`}
      primaryAction
      startOpen={!resolveDataSaverActive()}
      legend={active === 'vias' && hasPoints ? <Legend /> : undefined}
      notice={notice}
    />
  );

  return (
    <div className={`pub-split pub-mapa${mode === 'side' ? ' pub-split--map' : ''}`}>
      <div className="pub-split__side pub-stack pub-stack--loose">
        <h1 className="pub-h1" tabIndex={-1}>{mode === 'none' ? 'Datos de la emergencia' : 'Mapa de la emergencia'}</h1>
        <fieldset className="pub-field">
          <legend className="pub-label pub-layers__legend">Qué quieres ver</legend>
          <div className="pub-layers">
            {LAYERS.map((l) => {
              const items = layers[l.id].items;
              return (
                <label className="pub-layer" key={l.id}>
                  <input
                    type="radio"
                    name="layer"
                    className="pub-sr"
                    checked={active === l.id}
                    onChange={() => {
                      setActive(l.id);
                      setSelected(null);
                    }}
                  />
                  {l.label}
                  {items && <span className="pub-layer__count">{inPlace(items).length}</span>}
                </label>
              );
            })}
          </div>
        </fieldset>
        <PlaceFilter
          tight
          near={near}
          provinces={ECUADOR_PROVINCES}
          province={province}
          onProvince={(p) => {
            setProvince(p);
            setSelected(null);
          }}
        />
      </div>

      {/* En el teléfono el mapa va antes de la lista; en pantalla grande, el orden del teclado es lista y luego mapa. */}
      {mode === 'tap' && map}

      <section className="pub-stack" aria-labelledby="mapa-lista">
        <div className="pub-stack" style={{ gap: '0.375rem' }}>
          <h2 className="pub-h2" id="mapa-lista" tabIndex={-1} aria-live="polite">
            {spec.label}{province ? ` en ${province}` : near.at && hasPoints ? ' cerca de ti' : ''}
          </h2>
          {active === 'vias' && !!sorted?.length && (
            <p><strong>{[closed && `${closed} ${closed === 1 ? 'cerrada' : 'cerradas'}`, rest && `${rest} con problemas`].filter(Boolean).join(', ')}.</strong></p>
          )}
          {spec.note && !!sorted?.length && <p className="pub-item__meta pub-prose">{spec.note}</p>}
          {(active === 'albergues' || active === 'necesidades') && !!sorted?.length && !hasPoints && <p className="pub-item__meta pub-prose">{NO_POINT}</p>}
          {mode !== 'none' && hasPoints && (
            <p className="pub-item__meta">
              {active === 'vias' ? 'La línea marca el tramo que nombra la fuente, no el punto exacto del daño.' : 'Al llegar, confirma con la dirección escrita.'}
            </p>
          )}
          {mode !== 'none' && active === 'alertas' && sorted?.some((i) => i.zone || i.area) && <p className="pub-item__meta">Elige una alerta para ver su zona en el mapa.</p>}
          {mode !== 'none' && province && <p className="pub-item__meta">Toca el mapa para saber en qué cantón y parroquia está un lugar.</p>}
          {near.at && hasPoints && <p className="pub-item__meta">Distancia en línea recta. Por carretera puede ser más.</p>}
          {near.at && !hasPoints && !!sorted?.length && <p className="pub-item__meta">No podemos ordenarlos por cercanía. Elige tu provincia.</p>}
        </div>
        {reviewed && <ReviewedStatus {...layer} available={all !== null} what={active === 'albergues' ? 'albergues' : 'necesidades'} />}
        {!reviewed && failed && <LoadError what="estos datos" onRetry={retry} />}
        {!sorted && !failed && (!reviewed || online) && <Skeleton rows={4} />}
        {sorted?.length === 0 && <p>{fallback ? `La copia disponible no tiene ${active === 'albergues' ? 'albergues' : 'pedidos'} registrados${province ? ` en ${province}` : ''}. Puede haber registros nuevos que aún no descargaste.` : spec.empty}</p>}
        {!!sorted?.length && (
          <ItemList key={active + province} items={sorted} from={near.at} page={10} selected={selected} onSelect={setSelected} follow={mode === 'side'} warnOld={reviewed} actionsEnabled={!reviewed || online} />
        )}
        {mode !== 'none' && hasPoints && (
          <p className="pub-item__meta">
            Ubicaciones: enlaces del Ministerio y{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© colaboradores de OpenStreetMap</a>.
          </p>
        )}
        {active === 'vias' && <p>¿Viste otra vía cerrada? <a href="#reportar">Repórtala</a>.</p>}
        {(active === 'centros' || active === 'necesidades') && <p><a href="#donar">Cómo donar</a></p>}
        {active === 'albergues' && <p>¿Necesitas dónde dormir? <a href="#ayuda">Pide ayuda</a>.</p>}
      </section>

      {mode === 'side' && map}
    </div>
  );
}
