import { usePreference } from '../Studio/preferences.ts';
import { floorMaterials, wallMaterials } from '../../utils/textures.ts';

export default function useRecentMaterials(
  kind: 'floor' | 'wall',
  apply: (id: string) => void,
  disabled = false,
) {
  const options = kind === 'wall' ? wallMaterials : floorMaterials;
  const [ids, remember] = usePreference<string[]>(
    kind + '.recent',
    [],
    (a) => Array.isArray(a) && a.every((id) => Object.hasOwnProperty.call(options, id)),
  );
  function choose(id: string) {
    apply(id);
    remember([id, ...ids.filter((i) => i !== id)].slice(0, 4));
  }
  const recent = ids.length ? (
    <div className="recent-materials">
      Recent
      {ids.map((id) => (
        <button
          type="button"
          key={id}
          disabled={disabled}
          title={options[id].name}
          aria-label={'Reuse ' + options[id].name}
          onClick={() => choose(id)}
        >
          <img alt="" src={options[id].url} />
        </button>
      ))}
    </div>
  ) : null;
  return { choose, recent };
}
