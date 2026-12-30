import React, { useEffect, useMemo, useState } from 'react';
import {
    AlertCircle,
    Calendar,
    CheckCircle,
    ChevronLeft,
    ChevronRight,
    Clock,
    RefreshCw,
    Users,
    XCircle
} from 'lucide-react';
import Papa from 'papaparse';

const CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRmYHHgC8fEc1dEy_bWA8ozxOUXBYblqloUp_RN61iMNwsg04eiRSER9Q9RF6MpeA/pub?output=csv';

const cellText = (value) => String(value ?? '').trim();

const parseSheetDate = (value) => {
    const match = value.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
    if (!match) return null;

    const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const month = months.indexOf(match[2].slice(0, 3).toLowerCase());
    if (month === -1) return null;

    return new Date(Number(match[3]), month, Number(match[1]));
};

const dateKeyFor = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const parseLaboratorySheet = (csvText) => {
    const { data, errors } = Papa.parse(csvText, {
        header: false,
        skipEmptyLines: false
    });

    if (errors.length > 0) {
        console.warn('Some spreadsheet rows could not be parsed:', errors);
    }

    const headerIndex = data.findIndex((row) =>
        cellText(row[0]).toUpperCase() === 'DATE' &&
        cellText(row[1]).toUpperCase() === 'LABORATORY / ROOM'
    );

    if (headerIndex === -1) {
        throw new Error('The spreadsheet is missing its booking table header.');
    }

    const bookings = [];
    for (let index = headerIndex + 1; index < data.length; index += 1) {
        const values = (data[index] || []).map(cellText);
        if (values.every((value) => !value)) break;
        if (values[0].toUpperCase().startsWith('BOOKING GUIDELINES')) break;

        const [date, laboratory, timeSlot, reservedBy, status] = values;
        if (!date || !laboratory || !status) continue;
        const parsedDate = parseSheetDate(date);
        bookings.push({
            id: `${index}-${date}-${laboratory}`,
            date,
            dateKey: parsedDate ? dateKeyFor(parsedDate) : '',
            laboratory,
            timeSlot,
            reservedBy,
            status
        });
    }

    const timeSlots = data.map((row) => cellText(row[0]))
        .find((value) => value.includes('SLOT 1') && value.includes('SLOT 4')) || '';
    const guidelinesHeading = data.findIndex((row) =>
        cellText(row[0]).toUpperCase().startsWith('BOOKING GUIDELINES')
    );
    const guidelines = [];

    if (guidelinesHeading !== -1) {
        for (let index = guidelinesHeading + 1; index < data.length; index += 1) {
            const text = cellText(data[index]?.[0]);
            if (!text || text.toLowerCase().startsWith('your cooperation')) break;
            guidelines.push(text.replace(/^\d+\.\s*/, ''));
        }
    }

    if (bookings.length === 0) {
        throw new Error('No laboratory bookings were found in the spreadsheet.');
    }

    return { bookings, timeSlots, guidelines };
};

const getStatusStyle = (status) => {
    const normalizedStatus = status.toLowerCase();
    if (normalizedStatus === 'confirmed') {
        return {
            label: 'Confirmed',
            className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
            Icon: CheckCircle
        };
    }
    if (normalizedStatus === 'completed') {
        return {
            label: 'Completed',
            className: 'bg-blue-50 text-blue-700 border-blue-200',
            Icon: CheckCircle
        };
    }
    if (normalizedStatus === 'cancelled' || normalizedStatus === 'canceled') {
        return {
            label: 'Cancelled',
            className: 'bg-rose-50 text-rose-700 border-rose-200',
            Icon: XCircle
        };
    }
    return {
        label: status,
        className: 'bg-slate-100 text-slate-600 border-slate-200',
        Icon: AlertCircle
    };
};

const getDateTiming = (dateKey, todayKey) => {
    if (dateKey < todayKey) {
        return {
            key: 'past',
            label: 'Past',
            className: 'bg-slate-100 text-slate-500'
        };
    }
    if (dateKey > todayKey) {
        return {
            key: 'upcoming',
            label: 'Upcoming',
            className: 'bg-emerald-50 text-emerald-700'
        };
    }
    return {
        key: 'today',
        label: 'Today',
        className: 'bg-accent/10 text-accent'
    };
};

const Laboratory = () => {
    const [sheetData, setSheetData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [visibleMonth, setVisibleMonth] = useState(() => new Date());
    const [selectedDateKey, setSelectedDateKey] = useState(() => dateKeyFor(new Date()));
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError('');

        fetch(CSV_URL)
            .then((response) => {
                if (!response.ok) {
                    throw new Error(`Spreadsheet request failed (${response.status}).`);
                }
                return response.text();
            })
            .then((csvText) => {
                const parsedData = parseLaboratorySheet(csvText);
                if (active) setSheetData(parsedData);
            })
            .catch((fetchError) => {
                if (!active) return;
                console.error('Failed to load laboratory booking spreadsheet:', fetchError);
                setError('We could not load the laboratory schedule. Please try again shortly.');
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => { active = false; };
    }, [refreshKey]);

    const bookings = sheetData?.bookings || [];
    const bookingsByDate = useMemo(() => {
        const grouped = new Map();
        bookings.forEach((booking) => {
            if (!booking.dateKey) return;
            const dateBookings = grouped.get(booking.dateKey) || [];
            grouped.set(booking.dateKey, [...dateBookings, booking]);
        });
        return grouped;
    }, [bookings]);

    const stats = [
        {
            label: 'Total bookings',
            value: bookings.length,
            color: 'text-primary'
        },
        {
            label: 'Confirmed',
            value: bookings.filter((booking) => booking.status.toLowerCase() === 'confirmed').length,
            color: 'text-emerald-700'
        },
        {
            label: 'Completed',
            value: bookings.filter((booking) => booking.status.toLowerCase() === 'completed').length,
            color: 'text-blue-700'
        },
        {
            label: 'Cancelled',
            value: bookings.filter((booking) => ['cancelled', 'canceled'].includes(booking.status.toLowerCase())).length,
            color: 'text-rose-700'
        }
    ];

    const slots = (sheetData?.timeSlots || '')
        .split('|')
        .map((slot) => slot.trim())
        .filter(Boolean)
        .map((slot) => {
            const [name, ...description] = slot.split(':');
            return { name: name.trim(), description: description.join(':').trim() };
        });
    const monthYear = visibleMonth.getFullYear();
    const monthIndex = visibleMonth.getMonth();
    const monthTitle = visibleMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const firstWeekday = new Date(monthYear, monthIndex, 1).getDay();
    const daysInMonth = new Date(monthYear, monthIndex + 1, 0).getDate();
    const currentMonthKey = `${monthYear}-${String(monthIndex + 1).padStart(2, '0')}`;
    const todayKey = dateKeyFor(new Date());
    const bookedDatesInMonth = Array.from(bookingsByDate.entries())
        .filter(([dateKey]) => dateKey.startsWith(currentMonthKey))
        .sort(([firstDate], [secondDate]) => firstDate.localeCompare(secondDate))
        .map(([dateKey, dateBookings]) => ({
            dateKey,
            date: new Date(`${dateKey}T12:00:00`),
            bookings: dateBookings
        }));
    const mobileDateGroups = [
        {
            key: 'upcoming',
            title: 'Coming up',
            emptyMessage: 'No upcoming bookings this month.',
            dates: bookedDatesInMonth.filter(({ dateKey }) => getDateTiming(dateKey, todayKey).key === 'upcoming')
        },
        {
            key: 'today',
            title: 'Today',
            emptyMessage: 'No bookings scheduled today.',
            dates: todayKey.startsWith(currentMonthKey)
                ? [{
                    dateKey: todayKey,
                    date: new Date(`${todayKey}T12:00:00`),
                    bookings: bookingsByDate.get(todayKey) || []
                }]
                : []
        },
        {
            key: 'past',
            title: 'Already over',
            emptyMessage: 'No past bookings this month.',
            dates: bookedDatesInMonth.filter(({ dateKey }) => getDateTiming(dateKey, todayKey).key === 'past')
        }
    ];
    const timingCounts = bookings.reduce((counts, booking) => {
        if (!booking.dateKey.startsWith(currentMonthKey)) return counts;
        const timing = getDateTiming(booking.dateKey, todayKey).key;
        counts[timing] += 1;
        return counts;
    }, { upcoming: 0, today: 0, past: 0 });
    const calendarCells = [
        ...Array(firstWeekday).fill(null),
        ...Array.from({ length: daysInMonth }, (_, index) => index + 1)
    ];
    const selectedDate = selectedDateKey ? new Date(`${selectedDateKey}T12:00:00`) : null;
    const selectedDateTiming = selectedDateKey ? getDateTiming(selectedDateKey, todayKey) : null;
    const selectedDateBookings = bookingsByDate.get(selectedDateKey) || [];

    const changeMonth = (amount) => {
        setVisibleMonth(new Date(monthYear, monthIndex + amount, 1));
        setSelectedDateKey('');
    };

    return (
        <div className="min-h-screen bg-slate-50">
            <header className="border-b border-slate-200 bg-white">
                <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
                    <p className="text-xs font-black uppercase tracking-[0.2em] text-accent">Facilities / CEC</p>
                    <div className="mt-3 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                        <div className="flex items-center gap-3">
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/5 text-primary">
                                <Calendar size={22} />
                            </span>
                            <div>
                                <h1 className="font-display text-3xl font-black tracking-tight text-primary sm:text-4xl">
                                    Laboratory schedule
                                </h1>
                                <p className="mt-2 text-sm text-slate-500 sm:text-base">
                                    Select a date to view laboratory and room bookings.
                                </p>
                            </div>
                        </div>
                        <div className="text-sm font-semibold text-slate-500">
                            {monthTitle}
                        </div>
                    </div>
                    <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-100 pt-4 text-xs font-semibold text-slate-500">
                        {stats.map(({ label, value, color }) => (
                            <span key={label} className="inline-flex items-center gap-1.5">
                                <span className={`font-black ${color}`}>{loading ? '—' : value}</span>
                                {label}
                            </span>
                        ))}
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
                {error && (
                    <div className="flex flex-col gap-4 rounded-2xl border border-rose-200 bg-white p-5 text-rose-800 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                            <AlertCircle className="mt-0.5 shrink-0" size={20} />
                            <p className="text-sm font-semibold">{error}</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setRefreshKey((value) => value + 1)}
                            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-bold text-primary transition hover:bg-slate-50"
                        >
                            <RefreshCw size={16} /> Retry
                        </button>
                    </div>
                )}

                <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
                    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
                        <div className="mb-5 flex items-center justify-between">
                            <div>
                                <p className="text-[0.65rem] font-black uppercase tracking-[0.16em] text-slate-400">Booking calendar</p>
                                <h2 className="mt-1 font-display text-xl font-black tracking-tight text-primary sm:text-2xl">{monthTitle}</h2>
                                <p className="mt-1 text-xs font-medium text-slate-500">
                                    {timingCounts.upcoming} upcoming | {timingCounts.today} today | {timingCounts.past} past
                                </p>
                            </div>
                            <div className="flex items-center gap-1">
                                <button
                                    type="button"
                                    onClick={() => changeMonth(-1)}
                                    aria-label="Previous month"
                                    className="rounded-full border border-slate-200 p-2 text-slate-500 transition hover:border-slate-300 hover:bg-slate-50 hover:text-primary"
                                >
                                    <ChevronLeft size={20} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => changeMonth(1)}
                                    aria-label="Next month"
                                    className="rounded-full border border-slate-200 p-2 text-slate-500 transition hover:border-slate-300 hover:bg-slate-50 hover:text-primary"
                                >
                                    <ChevronRight size={20} />
                                </button>
                            </div>
                        </div>

                        <div className="hidden grid-cols-7 border-y border-slate-100 py-2 text-center md:grid">
                            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                                <div key={day} className="py-1 text-[0.6rem] font-black uppercase tracking-wider text-slate-400 sm:text-[0.7rem]">
                                    {day}
                                </div>
                            ))}
                        </div>
                        <div className="space-y-5 py-3 md:hidden">
                            {mobileDateGroups.map((group) => {
                                const bookingCount = group.dates.reduce((total, dateGroup) => total + dateGroup.bookings.length, 0);
                                return (
                                    <section key={group.key}>
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-xs font-black uppercase tracking-[0.12em] text-primary">{group.title}</h3>
                                            <span className="text-xs font-semibold tabular-nums text-slate-400">
                                                {bookingCount} {bookingCount === 1 ? 'booking' : 'bookings'}
                                            </span>
                                        </div>
                                        {group.dates.length > 0 ? (
                                            <div className="mt-2 space-y-2">
                                                {group.dates.map(({ dateKey, date, bookings: dateBookings }) => {
                                                    const isSelected = selectedDateKey === dateKey;
                                                    const timing = getDateTiming(dateKey, todayKey);
                                                    const roomSummary = [...new Set(dateBookings.map((booking) => booking.laboratory.split(':')[0].trim()))]
                                                        .slice(0, 2)
                                                        .join(', ');
                                                    return (
                                                        <button
                                                            key={dateKey}
                                                            type="button"
                                                            onClick={() => setSelectedDateKey(dateKey)}
                                                            aria-pressed={isSelected}
                                                            className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 ${
                                                                timing.key === 'today'
                                                                    ? 'border-accent/50 bg-accent/[0.04]'
                                                                    : isSelected
                                                                        ? 'border-primary bg-primary/[0.04]'
                                                                        : 'border-slate-200 bg-white hover:border-accent/50'
                                                            }`}
                                                        >
                                                            <span className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg ${
                                                                timing.key === 'today'
                                                                    ? 'bg-accent text-white'
                                                                    : isSelected
                                                                        ? 'bg-primary text-white'
                                                                        : 'bg-slate-50 text-primary'
                                                            }`}>
                                                                <span className="text-base font-black leading-none">{date.getDate()}</span>
                                                                <span className={`mt-1 text-[0.55rem] font-bold uppercase ${timing.key === 'today' || isSelected ? 'text-white/70' : 'text-slate-400'}`}>
                                                                    {date.toLocaleDateString('en-US', { month: 'short' })}
                                                                </span>
                                                            </span>
                                                            <span className="min-w-0 flex-1">
                                                                <span className="flex items-center justify-between gap-2">
                                                                    <span className="truncate text-sm font-bold text-primary">
                                                                        {date.toLocaleDateString('en-US', { weekday: 'long' })}
                                                                    </span>
                                                                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.6rem] font-bold ${timing.className}`}>
                                                                        {timing.label}
                                                                    </span>
                                                                </span>
                                                                <span className="mt-0.5 block truncate text-xs text-slate-500">
                                                                    {roomSummary}{dateBookings.length > 2 ? ` +${dateBookings.length - 2} more` : ''}
                                                                </span>
                                                            </span>
                                                            <span className="shrink-0 text-right">
                                                                <span className="block text-sm font-black tabular-nums text-primary">{dateBookings.length}</span>
                                                                <span className="text-[0.6rem] font-semibold text-slate-400">bookings</span>
                                                            </span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        ) : (
                                            <p className="mt-2 text-xs text-slate-400">{group.emptyMessage}</p>
                                        )}
                                    </section>
                                );
                            })}
                        </div>
                        <div className="hidden grid-cols-7 gap-1 py-3 md:grid md:gap-2">
                            {calendarCells.map((day, index) => {
                                if (!day) {
                                    return <div key={`empty-${index}`} className="min-h-[116px]" />;
                                }
                                const dateKey = dateKeyFor(new Date(monthYear, monthIndex, day));
                                const dayBookings = bookingsByDate.get(dateKey) || [];
                                const isSelected = selectedDateKey === dateKey;
                                const isToday = todayKey === dateKey;
                                const timing = getDateTiming(dateKey, todayKey);
                                return (
                                    <button
                                        key={dateKey}
                                        type="button"
                                        onClick={() => setSelectedDateKey(dateKey)}
                                        aria-label={`${monthTitle} ${day}${dayBookings.length ? `, ${dayBookings.length} bookings` : ', no bookings listed'}`}
                                        aria-pressed={isSelected}
                                        className={`flex min-h-[116px] flex-col items-stretch rounded-lg border p-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 ${
                                            isToday
                                                ? 'border-accent bg-accent text-white hover:bg-secondary'
                                                : isSelected
                                                    ? 'border-primary bg-primary text-white'
                                                    : dayBookings.length
                                                        ? 'border-primary bg-primary text-white hover:bg-secondary'
                                                        : 'border-slate-100 bg-white hover:bg-slate-50'
                                        }`}
                                    >
                                        <span className="flex w-full shrink-0 items-center justify-between gap-1">
                                            <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                                                isToday || isSelected || dayBookings.length
                                                    ? 'bg-white/15 text-white'
                                                    : 'text-slate-700'
                                            }`}>
                                                {day}
                                            </span>
                                            {dayBookings.length > 0 && (
                                                <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[0.55rem] font-black tabular-nums text-white">
                                                    {dayBookings.length}
                                                </span>
                                            )}
                                        </span>
                                        {dayBookings.length > 0 && (
                                            <span className="mt-1 block h-3 shrink-0 text-[0.52rem] font-black uppercase tracking-wide leading-3 text-white/70">
                                                {timing.label}
                                            </span>
                                        )}
                                        {dayBookings.length > 0 && (
                                            <span className="mt-1.5 hidden min-h-[52px] shrink-0 flex-col items-stretch justify-start gap-1 md:flex">
                                                {dayBookings.slice(0, 2).map((booking) => {
                                                    const bookingStatus = getStatusStyle(booking.status);
                                                    const roomName = booking.laboratory.split(':')[0].trim();
                                                    return (
                                                        <span
                                                            key={booking.id}
                                                            className={`flex h-5 items-center truncate rounded px-1 text-[0.58rem] font-semibold leading-none ${bookingStatus.className}`}
                                                            title={`${roomName} - ${booking.status}`}
                                                        >
                                                            {roomName}
                                                        </span>
                                                    );
                                                })}
                                                {dayBookings.length > 2 && (
                                                    <span className="flex h-4 items-center px-1 text-[0.58rem] font-semibold leading-none text-white/60">
                                                        +{dayBookings.length - 2} more
                                                    </span>
                                                )}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                        <div className="mt-2 hidden items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-500 md:flex">
                            <span>Select a date to view all room reservations and their status.</span>
                            <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold">
                                <span className="h-2.5 w-2.5 rounded-sm bg-accent" />
                                Today
                            </span>
                        </div>
                    </section>

                    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                            <div>
                                <p className="text-xs font-black uppercase tracking-[0.16em] text-accent">Selected date</p>
                                <div className="mt-1 flex flex-wrap items-center gap-2">
                                    <h2 className="font-display text-lg font-black text-primary">
                                        {selectedDate
                                            ? selectedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
                                            : 'Choose a date'}
                                    </h2>
                                    {selectedDateTiming && (
                                        <span className={`rounded-full px-2 py-0.5 text-[0.6rem] font-bold ${selectedDateTiming.className}`}>
                                            {selectedDateTiming.label}
                                        </span>
                                    )}
                                </div>
                            </div>
                            {selectedDateBookings.length > 0 && (
                                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
                                    {selectedDateBookings.length} {selectedDateBookings.length === 1 ? 'booking' : 'bookings'}
                                </span>
                            )}
                        </div>

                        {loading ? (
                            <div className="mt-5 space-y-3" aria-label="Loading selected date bookings">
                                <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
                                <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
                            </div>
                        ) : selectedDateBookings.length > 0 ? (
                            <div className="mt-4 space-y-3">
                                {selectedDateBookings.map((booking) => {
                                    const { label, className, Icon } = getStatusStyle(booking.status);
                                    return (
                                        <article key={booking.id} className="rounded-xl border border-slate-100 p-4">
                                            <div className="flex flex-wrap items-start justify-between gap-2">
                                                <h3 className="font-bold text-primary">{booking.laboratory}</h3>
                                                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[0.65rem] font-black uppercase ${className}`}>
                                                    <Icon size={12} /> {label}
                                                </span>
                                            </div>
                                            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs font-semibold text-slate-500">
                                                <span className="inline-flex items-center gap-1.5">
                                                    <Clock size={14} /> {booking.timeSlot || 'Time not specified'}
                                                </span>
                                                <span className="inline-flex items-center gap-1.5">
                                                    <Users size={14} /> {booking.reservedBy || 'Organizer not specified'}
                                                </span>
                                            </div>
                                        </article>
                                    );
                                })}
                            </div>
                        ) : (
                            <p className="mt-5 rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                                {selectedDateKey
                                    ? 'No bookings are listed for this date.'
                                    : 'Select a calendar date to see its bookings.'}
                            </p>
                        )}
                    </section>
                </div>

                {slots.length > 0 && (
                    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                        <div className="mb-5">
                            <p className="text-xs font-black uppercase tracking-[0.16em] text-accent">Daily schedule</p>
                            <h2 className="mt-2 font-display text-xl font-black text-primary sm:text-2xl">
                                Time slot guide
                            </h2>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {slots.map((slot) => (
                                <div key={slot.name} className="rounded-xl border border-slate-100 p-4">
                                    <p className="text-[0.65rem] font-black uppercase tracking-widest text-slate-400">{slot.name}</p>
                                    <p className="mt-2 text-sm font-bold text-primary">{slot.description}</p>
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                {sheetData?.guidelines?.length > 0 && (
                    <section className="border-t border-slate-200 pt-6">
                        <h2 className="font-display text-xl font-black text-primary sm:text-2xl">
                            Booking guidelines
                        </h2>
                        <ol className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
                            {sheetData.guidelines.map((guideline, index) => (
                                <li key={`${index}-${guideline}`} className="flex gap-4 py-3.5">
                                    <span className="w-6 shrink-0 pt-0.5 text-xs font-bold tabular-nums text-slate-400">
                                        {String(index + 1).padStart(2, '0')}
                                    </span>
                                    <p className="text-sm leading-relaxed text-slate-600">{guideline}</p>
                                </li>
                            ))}
                        </ol>
                        <p className="mt-4 text-sm text-slate-500">
                            Bookings and schedule changes:{' '}
                            <a href="mailto:labbooking@ceconline.edu" className="font-semibold text-primary hover:underline">
                                labbooking@ceconline.edu
                            </a>
                        </p>
                    </section>
                )}
            </main>
        </div>
    );
};

export default Laboratory;