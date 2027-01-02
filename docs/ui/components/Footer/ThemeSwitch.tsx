import { Themes, mergeClasses, useTheme } from '@expo/styleguide';
import { Laptop02Icon } from '@expo/styleguide-icons/outline/Laptop02Icon';
import { Moon01Icon } from '@expo/styleguide-icons/outline/Moon01Icon';
import { SunIcon } from '@expo/styleguide-icons/outline/SunIcon';
import { useIntl } from 'react-intl';

export function ThemeSwitch() {
  const intl = useIntl();
  const { themeName, setAutoMode, setDarkMode, setLightMode } = useTheme();
  const options = [
    {
      id: Themes.AUTO,
      label: intl.formatMessage({ id: 'themeAuto' }),
      Icon: Laptop02Icon,
      onSelect: setAutoMode,
    },
    {
      id: Themes.LIGHT,
      label: intl.formatMessage({ id: 'themeLight' }),
      Icon: SunIcon,
      onSelect: setLightMode,
    },
    {
      id: Themes.DARK,
      label: intl.formatMessage({ id: 'themeDark' }),
      Icon: Moon01Icon,
      onSelect: setDarkMode,
    },
  ];

  return (
    <div
      role="group"
      aria-label="Theme"
      className="flex gap-1 rounded-full border-[0.5px] border-default p-1">
      {options.map(({ id, label, Icon, onSelect }) => {
        const isSelected = (themeName ?? Themes.AUTO) === id;
        return (
          <button
            key={id}
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={isSelected}
            onClick={onSelect}
            className={mergeClasses(
              'flex rounded-full p-1.5 text-icon-secondary transition',
              'hocus:bg-element hocus:text-icon-default',
              isSelected && 'bg-element text-icon-default'
            )}>
            <Icon aria-hidden="true" className="icon-xs" />
          </button>
        );
      })}
    </div>
  );
}
