import classes from './RestoreSelectionBar.module.scss';

interface RestoreSelectionBarProps {
   includes: string[];
   excludes: string[];
   onChange: (includes: string[], excludes: string[]) => void;
}

/** Shows every included and excluded path, wherever it was chosen, so a selection
 * made in another directory is never invisible. No includes means the whole snapshot. */
const RestoreSelectionBar = ({ includes, excludes, onChange }: RestoreSelectionBarProps) => {
   const paths = (label: string, values: string[], remove: (value: string) => void) =>
      values.length > 0 && (
         <>
            <div className={classes.listLabel} aria-hidden="true">
               {label}
            </div>
            <ul aria-label={label} className={classes.paths}>
               {values.map((value) => (
                  <li key={value}>
                     <code title={value}>{value}</code>{' '}
                     <button
                        type="button"
                        className={`${classes.button} ${classes.removeButton}`}
                        aria-label={`Remove ${value} from ${label.toLowerCase()}`}
                        onClick={() => remove(value)}
                     >
                        Remove
                     </button>
                  </li>
               ))}
            </ul>
         </>
      );
   return (
      <div className={classes.selectionBar}>
         <div className={classes.summary}>
            <span>
               <strong>
                  {includes.length
                     ? `Restoring ${includes.length.toLocaleString('en-US')} included ${includes.length === 1 ? 'path' : 'paths'}`
                     : 'Restoring the entire snapshot'}
               </strong>
               {' • '}
               {excludes.length.toLocaleString('en-US')} exclusions
            </span>
            {(includes.length > 0 || excludes.length > 0) && (
               <button type="button" className={classes.button} onClick={() => onChange([], [])}>
                  Clear selection (restore entire snapshot)
               </button>
            )}
         </div>
         {paths('Included paths', includes, (value) =>
            onChange(
               includes.filter((path) => path !== value),
               excludes,
            ),
         )}
         {paths('Excluded paths', excludes, (value) =>
            onChange(
               includes,
               excludes.filter((path) => path !== value),
            ),
         )}
         <p>
            Include nothing to restore the entire snapshot. Including a directory restores everything inside it. Exclusions apply within that
            selection. The preview validates the complete selection.
         </p>
      </div>
   );
};

export default RestoreSelectionBar;
