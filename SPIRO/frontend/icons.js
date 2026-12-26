// An emoji symbol for every sport in backend/app/sports.py
const GROUPS = {
  '🏏': 'Cricket', '⚽': 'Football,Futsal', '🏀': 'Basketball,Netball,Korfball', '🏐': 'Volleyball,Beach Volleyball,Throwball',
  '🤾': 'Handball,Beach Handball,Dodgeball', '🏑': 'Field Hockey,Hurling,Floorball', '🏒': 'Ice Hockey,Roller Hockey',
  '🏉': 'Rugby Union,Rugby League,Australian Rules Football,Gaelic Football', '🏈': 'American Football', '⚾': 'Baseball',
  '🥎': 'Softball', '🥍': 'Lacrosse', '🤼': 'Kabaddi,Wrestling,Sambo', '🏃': 'Kho Kho,Athletics Sprints,Middle Distance Running,Long Distance Running,Marathon,Trail Running,Atya Patya,Parkour',
  '🤽': 'Water Polo', '🐎': 'Polo,Equestrian,Modern Pentathlon', '🥏': 'Ultimate Frisbee,Discus Throw', '🦶': 'Sepak Takraw',
  '🎾': 'Tennis,Soft Tennis,Padel', '🏓': 'Table Tennis,Pickleball', '🏸': 'Badminton', '🟡': 'Squash,Racquetball', '⛳': 'Golf',
  '🚶': 'Race Walking', '🚧': 'Hurdles', '🤸': 'High Jump,Artistic Gymnastics,Trampoline,Cheerleading,Mallakhamb', '🦘': 'Long Jump,Triple Jump',
  '🪜': 'Pole Vault', '💪': 'Shot Put,Arm Wrestling,Strongman,Bodybuilding', '🎯': 'Javelin Throw,Darts,Shooting', '🔨': 'Hammer Throw',
  '🏅': 'Decathlon,Triathlon,Duathlon', '🏊': 'Swimming,Open Water Swimming,Artistic Swimming', '🤿': 'Diving', '🏄': 'Surfing,Kitesurfing,Windsurfing,Water Skiing',
  '🚣': 'Rowing', '🛶': 'Canoeing,Kayaking', '⛵': 'Sailing', '🚴': 'Road Cycling,Track Cycling,BMX', '🚵': 'Mountain Biking',
  '🛹': 'Skateboarding', '🛼': 'Roller Skating,Inline Speed Skating', '🧗': 'Sport Climbing,Mountaineering', '🎀': 'Rhythmic Gymnastics',
  '💃': 'Dance Sport', '🏋️': 'Weightlifting,Powerlifting,CrossFit', '🪢': 'Tug of War', '🥊': 'Boxing,Kickboxing,Muay Thai,Mixed Martial Arts',
  '🥋': 'Karate,Taekwondo,Judo,Brazilian Jiu Jitsu,Wushu,Aikido,Kalaripayattu', '🥢': 'Silambam', '🤺': 'Fencing', '🏹': 'Archery',
  '🎱': 'Billiards,Snooker', '🎳': 'Bowling,Lawn Bowls', '⚪': 'Carrom', '♟️': 'Chess', '⛷️': 'Alpine Skiing,Cross Country Skiing,Biathlon,Ski Jumping',
  '🏂': 'Snowboarding', '⛸️': 'Figure Skating,Speed Skating', '🥌': 'Curling', '🛷': 'Bobsleigh,Luge', '🏎️': 'Motorsport Karting',
  '🏍️': 'Motorcycle Racing', '🎮': 'Esports', '🧘': 'Yoga Sport',
};
const ICONS = {};
for (const [icon, names] of Object.entries(GROUPS)) for (const n of names.split(',')) ICONS[n] = icon;
export const sportIcon = name => ICONS[name] || '🏅';
