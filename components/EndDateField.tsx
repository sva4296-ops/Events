import { useTranslation } from 'react-i18next';

import { DateTimeField } from '@/components/DateTimeField';
import { Toggle } from '@/components/Toggle';
import { parseIsoDate, toIsoDate } from '@/utils/dateInput';
import { formatEventDate } from '@/utils/format';

/** End date for hasEndDate() types. '' = same day as `startDate`, null = open until the organizer closes it. */
export function EndDateField({
  startDate,
  value,
  onChange,
}: {
  startDate: string;
  value: string | null;
  onChange: (next: string | null) => void;
}) {
  const { t } = useTranslation();
  const shown = value !== null && value.trim().length > 0 ? value : startDate;
  return (
    <>
      <Toggle label={t('endDate.openEnded')} value={value === null} onChange={(open) => onChange(open ? null : '')} />
      {value === null ? null : (
        <DateTimeField
          label={t('endDate.label')}
          mode="date"
          value={parseIsoDate(shown)}
          displayValue={shown.trim().length === 0 ? t('editEventForm.selectDate') : formatEventDate(shown)}
          onChange={(selected) => onChange(toIsoDate(selected))}
          minimumDate={startDate.trim().length > 0 ? parseIsoDate(startDate) : undefined}
          hint={t('endDate.hint')}
        />
      )}
    </>
  );
}
