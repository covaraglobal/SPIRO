"""Selectable sports. Cricket has an ML model; the others use session tracking."""
_RAW = """
Cricket,Football,Basketball,Volleyball,Beach Volleyball,Handball,Beach Handball,Field Hockey,Ice Hockey,
Roller Hockey,Rugby Union,Rugby League,American Football,Australian Rules Football,Gaelic Football,Hurling,
Baseball,Softball,Lacrosse,Netball,Kabaddi,Kho Kho,Futsal,Water Polo,Polo,Ultimate Frisbee,Sepak Takraw,
Dodgeball,Korfball,Throwball,Tennis,Table Tennis,Badminton,Squash,Padel,Pickleball,Racquetball,Soft Tennis,
Golf,Athletics Sprints,Middle Distance Running,Long Distance Running,Marathon,Trail Running,Race Walking,
Hurdles,High Jump,Long Jump,Triple Jump,Pole Vault,Shot Put,Discus Throw,Javelin Throw,Hammer Throw,
Decathlon,Triathlon,Duathlon,Modern Pentathlon,Swimming,Open Water Swimming,Diving,Artistic Swimming,
Surfing,Rowing,Canoeing,Kayaking,Sailing,Windsurfing,Kitesurfing,Water Skiing,Road Cycling,Track Cycling,
Mountain Biking,BMX,Skateboarding,Roller Skating,Inline Speed Skating,Sport Climbing,Mountaineering,
Artistic Gymnastics,Rhythmic Gymnastics,Trampoline,Parkour,Cheerleading,Dance Sport,Weightlifting,
Powerlifting,Bodybuilding,CrossFit,Strongman,Arm Wrestling,Tug of War,Boxing,Kickboxing,Muay Thai,Karate,
Taekwondo,Judo,Wrestling,Brazilian Jiu Jitsu,Mixed Martial Arts,Wushu,Kalaripayattu,Silambam,Fencing,
Sambo,Aikido,Archery,Shooting,Darts,Billiards,Snooker,Bowling,Lawn Bowls,Carrom,Chess,Equestrian,
Alpine Skiing,Cross Country Skiing,Biathlon,Ski Jumping,Snowboarding,Figure Skating,Speed Skating,Curling,
Bobsleigh,Luge,Motorsport Karting,Motorcycle Racing,Esports,Yoga Sport,Mallakhamb,Atya Patya,Floorball
"""
SPORTS = sorted({s.strip() for s in _RAW.replace("\n", "").split(",") if s.strip()})
ML_SPORT = "Cricket"
