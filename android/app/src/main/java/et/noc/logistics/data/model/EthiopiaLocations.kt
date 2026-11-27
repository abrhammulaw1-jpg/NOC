package et.noc.logistics.data.model

data class EthiopianCity(
    val city: String,
    val cityAm: String,
    val region: String,
    val lat: Double,
    val lng: Double
)

data class EthiopianRegion(
    val id: String,
    val nameEn: String,
    val nameAm: String,
    val capital: String,
    val cities: List<EthiopianCity>
)

object EthiopiaLocations {
    val regions: List<EthiopianRegion> = listOf(
        EthiopianRegion(
            id = "addis_ababa",
            nameEn = "Addis Ababa",
            nameAm = "አዲስ አበባ",
            capital = "Addis Ababa",
            cities = listOf(
                EthiopianCity("Addis Ababa", "አዲስ አበባ", "Addis Ababa", 9.0054, 38.7636),
                EthiopianCity("Kaliti Terminal", "ቃሊቲ ተርሚናል", "Addis Ababa", 8.9324, 38.7812),
                EthiopianCity("Akaki", "አቃቂ", "Addis Ababa", 8.8768, 38.7897),
                EthiopianCity("Bole Cargo Hub", "ቦሌ ካርጎ", "Addis Ababa", 8.9779, 38.7993)
            )
        ),
        EthiopianRegion(
            id = "dire_dawa",
            nameEn = "Dire Dawa",
            nameAm = "ድሬዳዋ",
            capital = "Dire Dawa",
            cities = listOf(
                EthiopianCity("Dire Dawa", "ድሬዳዋ", "Dire Dawa", 9.6009, 41.8501),
                EthiopianCity("Melka Jebdu", "መልካ ጀብዱ", "Dire Dawa", 9.6502, 41.7348)
            )
        ),
        EthiopianRegion(
            id = "oromia",
            nameEn = "Oromia",
            nameAm = "ኦሮሚያ",
            capital = "Adama",
            cities = listOf(
                EthiopianCity("Adama", "አዳማ", "Oromia", 8.5400, 39.2700),
                EthiopianCity("Modjo", "ሞጆ", "Oromia", 8.5867, 39.1211),
                EthiopianCity("Bishoftu", "ቢሾፍቱ", "Oromia", 8.7523, 38.9785),
                EthiopianCity("Jimma", "ጅማ", "Oromia", 7.6734, 36.8344),
                EthiopianCity("Shashamane", "ሻሸመኔ", "Oromia", 7.2000, 38.6000),
                EthiopianCity("Nekemte", "ነቀምቴ", "Oromia", 9.0893, 36.5554),
                EthiopianCity("Ambo", "አምቦ", "Oromia", 8.9833, 37.8500),
                EthiopianCity("Assela", "አሰላ", "Oromia", 7.9500, 39.1333),
                EthiopianCity("Bale Robe", "ባሌ ሮቤ", "Oromia", 7.1167, 40.0000),
                EthiopianCity("Chiro", "ጭሮ", "Oromia", 9.0695, 40.8667),
                EthiopianCity("Metu", "መቱ", "Oromia", 8.3000, 35.5833),
                EthiopianCity("Moyale", "ሞያሌ", "Oromia", 3.5333, 39.0500),
                EthiopianCity("Batu (Ziway)", "ባቱ (ዝዋይ)", "Oromia", 7.9333, 38.7167),
                EthiopianCity("Sebeta", "ሰበታ", "Oromia", 8.9167, 38.6167),
                EthiopianCity("Woliso", "ወሊሶ", "Oromia", 8.5333, 37.9667),
                EthiopianCity("Dembi Dolo", "ደምቢ ዶሎ", "Oromia", 8.5333, 34.8000),
                EthiopianCity("Gimbi", "ጊምቢ", "Oromia", 9.1667, 35.8333),
                EthiopianCity("Haramaya", "ሐረማያ", "Oromia", 9.4000, 42.0167),
                EthiopianCity("Yabello", "ያቤሎ", "Oromia", 4.8833, 38.0833)
            )
        ),
        EthiopianRegion(
            id = "amhara",
            nameEn = "Amhara",
            nameAm = "አማራ",
            capital = "Bahir Dar",
            cities = listOf(
                EthiopianCity("Bahir Dar", "ባህር ዳር", "Amhara", 11.5742, 37.3614),
                EthiopianCity("Gondar", "ጎንደር", "Amhara", 12.6000, 37.4667),
                EthiopianCity("Dessie", "ደሴ", "Amhara", 11.1333, 39.6333),
                EthiopianCity("Kombolcha", "ኮምቦልቻ", "Amhara", 11.0815, 39.7434),
                EthiopianCity("Debre Birhan", "ደብረ ብርሃን", "Amhara", 9.6800, 39.5300),
                EthiopianCity("Debre Markos", "ደብረ ማርቆስ", "Amhara", 10.3500, 37.7333),
                EthiopianCity("Woldia", "ወልዲያ", "Amhara", 11.8333, 39.6000),
                EthiopianCity("Debre Tabor", "ደብረ ታቦር", "Amhara", 11.8500, 38.0167),
                EthiopianCity("Lalibela", "ላሊበላ", "Amhara", 12.0322, 39.0472),
                EthiopianCity("Injibara", "እንጅባራ", "Amhara", 10.9500, 36.9333),
                EthiopianCity("Metema", "መተማ", "Amhara", 12.9500, 36.1500),
                EthiopianCity("Kemise", "ከሚሴ", "Amhara", 10.7167, 39.8667)
            )
        ),
        EthiopianRegion(
            id = "tigray",
            nameEn = "Tigray",
            nameAm = "ትግራይ",
            capital = "Mekelle",
            cities = listOf(
                EthiopianCity("Mekelle", "መቀሌ", "Tigray", 13.4967, 39.4753),
                EthiopianCity("Adigrat", "አዲግራት", "Tigray", 14.2770, 39.4620),
                EthiopianCity("Aksum", "አክሱም", "Tigray", 14.1211, 38.7234),
                EthiopianCity("Shire", "ሽሬ", "Tigray", 14.1000, 38.2833),
                EthiopianCity("Adwa", "አድዋ", "Tigray", 14.1667, 38.9000),
                EthiopianCity("Alamata", "አላማጣ", "Tigray", 12.4167, 39.5500),
                EthiopianCity("Humera", "ሁመራ", "Tigray", 14.2950, 36.6175),
                EthiopianCity("Wukro", "ውቅሮ", "Tigray", 13.7833, 39.6000)
            )
        ),
        EthiopianRegion(
            id = "sidama",
            nameEn = "Sidama",
            nameAm = "ሲዳማ",
            capital = "Hawassa",
            cities = listOf(
                EthiopianCity("Hawassa", "ሀዋሳ", "Sidama", 7.0504, 38.4955),
                EthiopianCity("Yirgalem", "ይርጋለም", "Sidama", 6.7500, 38.4167),
                EthiopianCity("Aleta Wondo", "አለታ ወንዶ", "Sidama", 6.6000, 38.4167),
                EthiopianCity("Daye", "ዳዬ", "Sidama", 6.5500, 38.8000)
            )
        ),
        EthiopianRegion(
            id = "central_ethiopia",
            nameEn = "Central Ethiopia",
            nameAm = "ማዕከላዊ ኢትዮጵያ",
            capital = "Hosanna",
            cities = listOf(
                EthiopianCity("Hosanna", "ሆሳዕና", "Central Ethiopia", 7.5500, 37.8500),
                EthiopianCity("Welkite", "ወልቂጤ", "Central Ethiopia", 8.2833, 37.7833),
                EthiopianCity("Worabe", "ወራቤ", "Central Ethiopia", 8.0167, 38.1833),
                EthiopianCity("Butajira", "ቡታጅራ", "Central Ethiopia", 8.1167, 38.3667),
                EthiopianCity("Durame", "ዱራሜ", "Central Ethiopia", 7.2333, 37.8833),
                EthiopianCity("Halaba Kulito", "ሀላባ ቁሊቶ", "Central Ethiopia", 7.3167, 38.0833)
            )
        ),
        EthiopianRegion(
            id = "south_ethiopia",
            nameEn = "South Ethiopia",
            nameAm = "ደቡብ ኢትዮጵያ",
            capital = "Wolaita Sodo",
            cities = listOf(
                EthiopianCity("Wolaita Sodo", "ወላይታ ሶዶ", "South Ethiopia", 6.8500, 37.7500),
                EthiopianCity("Arba Minch", "አርባ ምንጭ", "South Ethiopia", 6.0333, 37.5500),
                EthiopianCity("Dilla", "ዲላ", "South Ethiopia", 6.4167, 38.3167),
                EthiopianCity("Jinka", "ጂንካ", "South Ethiopia", 5.7833, 36.5667),
                EthiopianCity("Sawla", "ሳውላ", "South Ethiopia", 6.3000, 36.8833),
                EthiopianCity("Karat (Konso)", "ካራት (ኮንሶ)", "South Ethiopia", 5.3333, 37.4333)
            )
        ),
        EthiopianRegion(
            id = "south_west_ethiopia",
            nameEn = "South West Ethiopia Peoples'",
            nameAm = "ደቡብ ምዕራብ ኢትዮጵያ",
            capital = "Bonga",
            cities = listOf(
                EthiopianCity("Bonga", "ቦንጋ", "South West Ethiopia Peoples'", 7.2667, 36.2333),
                EthiopianCity("Mizan Teferi", "ሚዛን ተፈሪ", "South West Ethiopia Peoples'", 6.9833, 35.5833),
                EthiopianCity("Tepi", "ቴፒ", "South West Ethiopia Peoples'", 7.2000, 35.4500),
                EthiopianCity("Tercha", "ተርጫ", "South West Ethiopia Peoples'", 7.1833, 37.1667)
            )
        ),
        EthiopianRegion(
            id = "somali",
            nameEn = "Somali",
            nameAm = "ሶማሌ",
            capital = "Jijiga",
            cities = listOf(
                EthiopianCity("Jijiga", "ጅግጅጋ", "Somali", 9.3500, 42.8000),
                EthiopianCity("Gode", "ጎዴ", "Somali", 5.9500, 43.5500),
                EthiopianCity("Kebri Dehar", "ቀብሪ ደሃር", "Somali", 6.7333, 44.2667),
                EthiopianCity("Degehabur", "ደገሃቡር", "Somali", 8.2167, 43.5667),
                EthiopianCity("Tog Wajale", "ቶግ ውጫሌ", "Somali", 9.6000, 43.3333),
                EthiopianCity("Shinile", "ሽኒሌ", "Somali", 9.6833, 41.8500)
            )
        ),
        EthiopianRegion(
            id = "afar",
            nameEn = "Afar",
            nameAm = "አፋር",
            capital = "Semera",
            cities = listOf(
                EthiopianCity("Semera", "ሰመራ", "Afar", 11.7956, 41.0086),
                EthiopianCity("Awash", "አዋሽ", "Afar", 8.9833, 40.1667),
                EthiopianCity("Logiya", "ሎጊያ", "Afar", 11.7167, 40.9833),
                EthiopianCity("Mille", "ሚሌ", "Afar", 11.4167, 40.7667),
                EthiopianCity("Asaita", "አሳይታ", "Afar", 11.5667, 41.4333),
                EthiopianCity("Abala", "አባላ", "Afar", 13.3500, 39.7500)
            )
        ),
        EthiopianRegion(
            id = "benishangul_gumuz",
            nameEn = "Benishangul-Gumuz",
            nameAm = "ቤንሻንጉል ጉሙዝ",
            capital = "Assosa",
            cities = listOf(
                EthiopianCity("Assosa", "አሶሳ", "Benishangul-Gumuz", 10.0667, 34.5333),
                EthiopianCity("Gilgel Beles", "ግልገል በለስ", "Benishangul-Gumuz", 11.1667, 36.2500),
                EthiopianCity("Chagni", "ቻግኒ", "Benishangul-Gumuz", 10.9500, 36.5000),
                EthiopianCity("Kamashi", "ካማሺ", "Benishangul-Gumuz", 9.5167, 35.8833)
            )
        ),
        EthiopianRegion(
            id = "gambela",
            nameEn = "Gambela",
            nameAm = "ጋምቤላ",
            capital = "Gambela",
            cities = listOf(
                EthiopianCity("Gambela", "ጋምቤላ", "Gambela", 8.2500, 34.5833),
                EthiopianCity("Itang", "ኢታንግ", "Gambela", 8.2000, 34.2833),
                EthiopianCity("Pugnido", "ፑኚዶ", "Gambela", 7.6500, 34.2667),
                EthiopianCity("Abobo", "አቦቦ", "Gambela", 7.8500, 34.5500)
            )
        ),
        EthiopianRegion(
            id = "harari",
            nameEn = "Harari",
            nameAm = "ሐረሪ",
            capital = "Harar",
            cities = listOf(
                EthiopianCity("Harar", "ሐረር", "Harari", 9.3139, 42.1182)
            )
        )
    )

    val allCities: List<EthiopianCity> = regions.flatMap { it.cities }

    fun citiesForRegion(regionNameEn: String): List<EthiopianCity> {
        return regions.find { it.nameEn == regionNameEn }?.cities ?: allCities
    }
}
