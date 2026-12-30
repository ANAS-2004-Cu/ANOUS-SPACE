import { Card, DeckId } from './types.js';

const card = (en: string, ar: string, enDetail: string, arDetail: string, effect: Card['effect']): Card => ({
  text: { en, ar },
  detail: { en: enDetail, ar: arDetail },
  effect,
});

/** Original card texts. Tile numbers are indexes into BOARD. */
export const CARDS: Record<DeckId, Card[]> = {
  luck: [
    card('Your wedding money came back to you', 'نقطة فرحك رجعت لك أخيرًا', 'Take 50 from every player', 'خد 50 من كل لاعب', { kind: 'fromEach', amount: 50 }),
    card('A relative needs company on a trip', 'قريبك عايز حد يسافر معاه', 'Go to Amman or Damascus and take 100', 'روح عمان أو دمشق وخد 100', { kind: 'chooseCity', tiles: [26, 22], bonus: 100 }),
    card('Your savings circle paid out early', 'قبضت الجمعية بدري', 'Take 150, or a free city worth 150 or less', 'خد 150، أو مدينة ببلاش تمنها 150 أو أقل', { kind: 'cashOrCity', amount: 150, maxPrice: 150 }),
    card('The whole street remembered your birthday', 'الشارع كله افتكر عيد ميلادك', 'Take 30 from every player', 'خد 30 من كل لاعب', { kind: 'fromEach', amount: 30 }),
    card('You found money in last winter’s jacket', 'لقيت فلوس في جيب جاكيت الشتا', 'Take 50', 'خد 50', { kind: 'gain', amount: 50 }),
    card('Your manager approved the bonus. No one knows how', 'المدير وافق على الحافز ومحدش عارف إزاي', 'Take 100', 'خد 100', { kind: 'gain', amount: 100 }),
    card('A friend in high places', 'ليك واسطة تقيلة', 'The bank covers your next payment', 'البنك هيدفع عنك الدفعة الجاية', { kind: 'shield' }),
    card('Your aunt left you something in Bahrain', 'خالتك سايبة لك أمانة في البحرين', 'Go to Bahrain', 'روح البحرين', { kind: 'moveTo', tile: 11 }),
    card('Eid clothes for the whole house', 'لبس العيد للبيت كله', 'Pay 100', 'ادفع 100', { kind: 'pay', amount: 100 }),
    card('The neighbour’s window met your ball', 'كورتك لبست في شباك الجيران', 'Pay 50', 'ادفع 50', { kind: 'pay', amount: 50 }),
    card('Private lessons season', 'موسم الدروس الخصوصية', 'Pay 100', 'ادفع 100', { kind: 'pay', amount: 100 }),
    card('You swore the next round was on you', 'حلفت إن الحساب عندك', 'Pay 150', 'ادفع 150', { kind: 'pay', amount: 150 }),
    card('You scratched a parked microbus', 'خدشت ميكروباص راكن', 'Pay 100', 'ادفع 100', { kind: 'pay', amount: 100 }),
    card('A bump, and the insurance actually answered', 'خبطة والتأمين رد عليك فعلًا', 'Take 200 and go back 5 squares', 'خد 200 وارجع 5 خانات', { kind: 'back', steps: 5, bonus: 200 }),
    card('The road is suspiciously empty', 'الطريق فاضي بشكل مريب', 'Move 4 squares and pay only half the rent', 'اتقدم 4 خانات وادفع نص الإيجار بس', { kind: 'advance', steps: 4, rentFactor: 0.5 }),
  ],
  court: [
    card('Case of mistaken identity, cleared', 'طلع تشابه أسماء', 'Take 200 compensation', 'خد 200 تعويض', { kind: 'gain', amount: 200 }),
    card('Your cousin is a very good lawyer', 'ابن عمك طلع محامي شاطر', 'Keep this safety pass until you need it', 'بطاقة أمان: احتفظ بيها لحد ما تحتاجها', { kind: 'safety' }),
    card('The court returned your deposit', 'المحكمة رجعت لك الأمانة', 'Take 100', 'خد 100', { kind: 'gain', amount: 100 }),
    card('Caught parking on the governor’s spot', 'ركنت في مكان المحافظ', 'Go straight to jail', 'على سجن الحظ فورًا', { kind: 'jail', fine: 0 }),
    card('Your buildings won the beautiful-street prize', 'عمارتك كسبت جايزة أجمل شارع', 'Take 20 for every building you own', 'خد 20 عن كل مبنى عندك', { kind: 'perBuilding', amounts: [20, 20, 20] }),
    card('You lost the case', 'القضية راحت عليك', 'Pay 50 in fees', 'ادفع 50 أتعاب', { kind: 'pay', amount: 50 }),
    card('The inspection committee dropped by', 'لجنة الحي عدت عليك', 'Pay 25 per garage, 100 per rest house, 50 per market', 'ادفع 25 عن الجراج و100 عن الاستراحة و50 عن السوق', { kind: 'repairs', amounts: [25, 100, 50] }),
    card('A boundary dispute went your way', 'كسبت خناقة الحدود', 'Owners of Beirut, Kuwait and Sanaa pay you 50 each', 'خد 50 من أصحاب بيروت والكويت وصنعاء', { kind: 'fromOwners', tiles: [4, 32, 30], amount: 50 }),
    card('Your friends lost the case against you', 'صحابك خسروا القضية ضدك', 'Take 25 from every player', 'خد 25 من كل لاعب', { kind: 'fromEach', amount: 25 }),
    card('You testified about something you never saw', 'شهدت على حاجة ما شفتهاش', 'Pay 100 or go to jail', 'ادفع 100 أو روح السجن', { kind: 'payOrJail', amount: 100 }),
    card('You beat the bank in court', 'كسبت قضيتك ضد البنك', 'Take 100, or a free city worth 150 or less', 'خد 100، أو مدينة تمنها 150 أو أقل', { kind: 'cashOrCity', amount: 100, maxPrice: 150 }),
    card('You drove through the checkpoint waving', 'عديت من الكمين وأنت بتشاور', 'Pay 100 and go to jail', 'ادفع 100 وروح السجن', { kind: 'jail', fine: 100 }),
    card('You met a lamp post', 'سلمت على عمود النور بعربيتك', 'Pay 50 for repairs', 'ادفع 50 تصليحات', { kind: 'pay', amount: 50 }),
    card('Wedding speakers at 3 a.m.', 'سماعات الفرح للساعة 3 الفجر', 'Miss your next turn and pay 50', 'هتفوت دورك الجاي وتدفع 50', { kind: 'skip', fine: 50 }),
    card('Your complaint was finally answered', 'الشكوى اترد عليها أخيرًا', 'Take 75', 'خد 75', { kind: 'gain', amount: 75 }),
  ],
};
