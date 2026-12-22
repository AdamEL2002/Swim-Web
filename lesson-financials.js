export const lessonTypes = {
  group: { label: 'Group lesson', pricePence: 1350 },
  '2:1': { label: '2:1 lesson', pricePence: 2500 },
  '1:1': { label: '1:1 lesson', pricePence: 4000 }
};

const dailyCosts = [
  { day: 'Monday', rentalHours: 2.5, rentalTimes: '3:45 - 6:15 PM', staff: 'Ikram', staffHours: 2.75, staffDuration: '2 hours 45 minutes' },
  { day: 'Thursday', rentalHours: 2, rentalTimes: '3:45 - 5:45 PM', staff: 'Victoria', staffHours: 2.5, staffDuration: '2 hours 30 minutes' }
];

export const calculateLessonFinancials = (classes, swimmerFinance = {}) => dailyCosts.map(cost => {
  const counts = { group: 0, '2:1': 0, '1:1': 0 };
  const names = { group: [], '2:1': [], '1:1': [] };
  const ids = new Set();
  const bookings = new Set();
  for (const group of classes.filter(group => group.day === cost.day)) {
    for (const swimmer of group.swimmers) {
      const bookingId = JSON.stringify([swimmer.id, swimmer.lessonId || 'primary']);
      if (bookings.has(bookingId)) continue;
      bookings.add(bookingId);
      ids.add(swimmer.id);
      const savedType = swimmer.lessonId === 'additional'
        ? swimmerFinance[swimmer.id]?.additionalLessonType : swimmerFinance[swimmer.id]?.lessonType;
      const type = Object.hasOwn(lessonTypes, savedType) ? savedType : 'group';
      counts[type] += 1;
      names[type].push(swimmer.name || 'Unnamed swimmer');
    }
  }
  Object.values(names).forEach(list => list.sort((a, b) => a.localeCompare(b, 'en-GB', { sensitivity: 'base' })));
  const revenuePence = Object.entries(counts).reduce((total, [type, count]) => total + count * lessonTypes[type].pricePence, 0);
  const rentPence = Math.round(cost.rentalHours * 9500);
  const primaryStaffPence = Math.round(cost.staffHours * 2500);
  const massiPence = Math.round(cost.staffHours * 1500);
  const staffPence = primaryStaffPence + massiPence;
  return {
    ...cost, counts, names, children: ids.size, bookings: bookings.size, revenuePence, rentPence, staffPence, primaryStaffPence, massiPence,
    profitPence: revenuePence - rentPence - staffPence
  };
});
