// Справочные данные: тарифы, модели и машины в Тбилиси.
// Структура повторяет модель данных из Kate Guseva. Carsharing.drawio

const TARIFFS = {
  economy: { id: "economy", name: "Эконом", drive: 0.45, pause: 0.2, freeWait: 15 },
  comfort: { id: "comfort", name: "Комфорт", drive: 0.65, pause: 0.3, freeWait: 15 },
  business: { id: "business", name: "Бизнес", drive: 1.1, pause: 0.5, freeWait: 10 },
};

const MODELS = {
  prius: { brand: "Toyota", name: "Prius", cls: "economy", body: "Хэтчбек", gear: "auto", fuel: "hybrid", seats: 5 },
  elantra: { brand: "Hyundai", name: "Elantra", cls: "economy", body: "Седан", gear: "auto", fuel: "petrol", seats: 5 },
  rio: { brand: "Kia", name: "Rio", cls: "economy", body: "Седан", gear: "manual", fuel: "petrol", seats: 5 },
  camry: { brand: "Toyota", name: "Camry", cls: "comfort", body: "Седан", gear: "auto", fuel: "hybrid", seats: 5 },
  octavia: { brand: "Skoda", name: "Octavia", cls: "comfort", body: "Универсал", gear: "auto", fuel: "petrol", seats: 5 },
  tucson: { brand: "Hyundai", name: "Tucson", cls: "comfort", body: "Кроссовер", gear: "auto", fuel: "petrol", seats: 5 },
  sienna: { brand: "Toyota", name: "Sienna", cls: "comfort", body: "Минивэн", gear: "auto", fuel: "hybrid", seats: 7 },
  eclass: { brand: "Mercedes-Benz", name: "E 200", cls: "business", body: "Седан", gear: "auto", fuel: "petrol", seats: 5 },
  model3: { brand: "Tesla", name: "Model 3", cls: "business", body: "Седан", gear: "auto", fuel: "electric", seats: 5 },
};

const GEAR = { auto: "Автомат", manual: "Механика" };
const FUEL = { petrol: "Бензин", hybrid: "Гибрид", electric: "Электро" };

// [id, модель, госномер, цвет, широта, долгота, топливо %]
const CARS = [
  [1, "prius", "GZ-101-TB", "Белый", 41.6976, 44.7999, 82],
  [2, "prius", "GZ-114-TB", "Серебристый", 41.7092, 44.7876, 46],
  [3, "elantra", "GZ-205-TB", "Синий", 41.7151, 44.7826, 64],
  [4, "rio", "GZ-232-TB", "Красный", 41.6938, 44.8082, 91],
  [5, "rio", "GZ-247-TB", "Белый", 41.7224, 44.7713, 23],
  [6, "camry", "GZ-318-TB", "Чёрный", 41.7031, 44.7935, 77],
  [7, "octavia", "GZ-342-TB", "Серый", 41.7189, 44.7942, 58],
  [8, "tucson", "GZ-377-TB", "Зелёный", 41.7262, 44.7568, 69],
  [9, "sienna", "GZ-390-TB", "Белый", 41.6895, 44.8193, 88],
  [10, "eclass", "GZ-511-TB", "Чёрный", 41.7068, 44.7811, 95],
  [11, "model3", "GZ-560-TB", "Белый", 41.7115, 44.7681, 71],
  [12, "model3", "GZ-574-TB", "Синий", 41.6855, 44.8019, 34],
  [13, "elantra", "GZ-219-TB", "Серый", 41.7337, 44.7686, 52],
  [14, "camry", "GZ-325-TB", "Белый", 41.6999, 44.8125, 40],
  [15, "prius", "GZ-129-TB", "Белый", 41.7251, 44.7863, 97],
  [16, "tucson", "GZ-381-TB", "Серый", 41.6929, 44.7894, 61],
].map(([id, model, plate, color, lat, lng, fuel]) => ({ id, model, plate, color, lat, lng, fuel }));

// Пользователь стоит у метро Руставели
const ME = { lat: 41.7036, lng: 44.7929 };
