import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { DayPicker } from 'react-day-picker';
import { pt } from 'react-day-picker/locale';
import { format, parseISO, isValid } from 'date-fns';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
export default function SessionDate({value, disabled, change}: {
  value?: string; disabled: boolean; change: (date?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const date = value && isValid(parseISO(value)) ? parseISO(value) : undefined;
  function choose(day?: Date) {
    change(day && format(day, 'yyyy-MM-dd'));
    setOpen(false);
  }
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger disabled={disabled} aria-label="Data da sessão" className="justify-start!">
      <CalendarDays size={16}/>{date ? format(date, 'dd MMMM yyyy', {locale:pt}) : 'Escolher data'}
    </PopoverTrigger>
    <PopoverContent align="end" className="session-calendar">
      <DayPicker mode="single" locale={pt} weekStartsOn={1} defaultMonth={date} selected={date}
        onSelect={choose} showOutsideDays fixedWeeks/>
      <div className="flex justify-between border-t border-(--line) pt-2">
        <button disabled={!date} onClick={() => choose()}>Limpar</button>
        <button onClick={() => choose(new Date())}>Hoje</button>
      </div>
    </PopoverContent>
  </Popover>;
}
