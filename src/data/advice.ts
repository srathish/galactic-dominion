/** What to do about a shortage, in plain words. Used wherever the game says you lack something. */
export const ADVICE: Record<string, string> = {
  minerals: "Build Industrial districts next to hills or ore, research Automated mining, set up outposts on asteroid belts, or buy minerals on the market.",
  energy: "Build Energy districts (best next to desert, coast, uranium or hydrocarbons), research Advanced solar power or Nuclear fusion, or harvest a gas giant with an outpost.",
  food: "Build Agricultural districts next to rivers, grassland or fertile soil, or research Advanced agriculture.",
  credits: "Build Commercial districts next to homes, roads or the sea, research Global trade, or sign trade agreements.",
  influence: "Influence comes from your capital, Spaceports, Defense bases and technologies such as Advanced communication.",
  housing: "Densify the city so it builds upward. A new Residential district is only needed once the city is already as dense as your technology allows, and a city can have at most six. On hostile worlds, terraforming and Environmental adaptation raise how many people fit.",
  science: "Build Research campuses next to mountains or forest, and Quantum laboratories later.",
  production: "Build Industrial districts and Robotics works, and keep energy positive.",
  supply: "Build more Spaceports for supply capacity, grow more food on Earth, or build farms in the colony.",
  stability: "Build Cultural districts and Defense bases, relieve crowding with housing, fix shortages, and end wars."
};
export const lacking = (what: string, need: string) => `${need} ${ADVICE[what] ?? ""}`.trim();
