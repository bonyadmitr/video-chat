// The code both people compare aloud. The same number is the same thing in both
// languages: one may have the page in English and the other in Russian. The
// order must never change, or two versions would show different codes.
export const WORDS = `
apple яблоко, bread хлеб, cheese сыр, honey мёд, sugar сахар, pepper перец, onion лук, carrot морковь,
potato картошка, tomato помидор, cucumber огурец, cabbage капуста, garlic чеснок, mushroom гриб, lemon лимон, orange апельсин,
banana банан, cherry вишня, grape виноград, melon дыня, peach персик, pear груша, plum слива, strawberry клубника,
nut орех, rice рис, soup суп, cake торт, candy конфета, chocolate шоколад, coffee кофе, tea чай,
milk молоко, water вода, juice сок, egg яйцо, butter масло, salt соль, flour мука, cookie печенье,
dog собака, cat кошка, horse лошадь, cow корова, goat коза, sheep овца, pig свинья, rabbit заяц,
wolf волк, fox лиса, bear медведь, tiger тигр, lion лев, elephant слон, camel верблюд, monkey обезьяна,
giraffe жираф, zebra зебра, kangaroo кенгуру, hedgehog ёж, squirrel белка, beaver бобр, deer олень, mouse мышь,
chicken курица, duck утка, goose гусь, eagle орёл, owl сова, parrot попугай, penguin пингвин, swan лебедь,
crow ворона, pigeon голубь, sparrow воробей, stork аист, turtle черепаха, frog лягушка, snake змея, crocodile крокодил,
whale кит, dolphin дельфин, shark акула, crab краб, bee пчела, butterfly бабочка, spider паук, ant муравей,
tree дерево, flower цветок, rose роза, grass трава, leaf лист, forest лес, oak дуб, birch берёза,
sun солнце, moon луна, star звезда, cloud облако, rain дождь, snow снег, wind ветер, lightning молния,
rainbow радуга, fire огонь, ice лёд, smoke дым, stone камень, sand песок, gold золото, silver серебро,
river река, lake озеро, sea море, island остров, mountain гора, desert пустыня, cave пещера, waterfall водопад,
house дом, castle замок, tower башня, bridge мост, road дорога, garden сад, school школа, theatre театр,
door дверь, window окно, roof крыша, wall стена, floor пол, stairs лестница, room комната, kitchen кухня,
table стол, chair стул, bed кровать, sofa диван, lamp лампа, mirror зеркало, carpet ковёр, clock часы,
cup чашка, plate тарелка, spoon ложка, fork вилка, knife нож, kettle чайник, bottle бутылка, bucket ведро,
key ключ, box коробка, bag сумка, basket корзина, umbrella зонт, candle свеча, soap мыло, towel полотенце,
book книга, newspaper газета, letter письмо, pencil карандаш, paper бумага, scissors ножницы, map карта, ticket билет,
hat шляпа, coat пальто, shirt рубашка, dress платье, trousers брюки, shoe ботинок, glove перчатка, scarf шарф,
belt ремень, button пуговица, pocket карман, ring кольцо, crown корона, glasses очки, needle игла, thread нитка,
car машина, bus автобус, train поезд, plane самолёт, ship корабль, boat лодка, bicycle велосипед, tractor трактор,
rocket ракета, wheel колесо, anchor якорь, sail парус, engine мотор, tent палатка, compass компас, flag флаг,
hammer молоток, saw пила, axe топор, nail гвоздь, shovel лопата, ladder стремянка, rope верёвка, chain цепь,
guitar гитара, piano пианино, violin скрипка, drum барабан, trumpet труба, bell колокол, whistle свисток, song песня,
ball мяч, doll кукла, kite воздушный змей, chess шахматы, dice кубик, sledge санки, skis лыжи, skates коньки,
doctor врач, teacher учитель, cook повар, pilot пилот, sailor моряк, soldier солдат, king король, queen королева,
hand рука, foot нога, head голова, eye глаз, ear ухо, nose нос, tooth зуб, heart сердце,
brush щётка, broom метла, comb расчёска, pillow подушка, blanket одеяло, camera фотоаппарат, telephone телефон, radio радио,
winter зима, summer лето, morning утро, night ночь, holiday праздник, gift подарок, picture картина, coin монета
`.trim().split(/,\s*/).map((pair) => {
  const [en, ...ru] = pair.split(" ");
  return { en, ru: ru.join(" ") };
});
