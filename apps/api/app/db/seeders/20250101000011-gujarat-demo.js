'use strict';
// Demo data, Gujarat edition: TWO organizations through the real API, every screen filled with realistic Gujarati data.
//   1. Narmada Student Homes (Ahmedabad) - 2 hostels: Sabarmati Residency (Boys, Ahmedabad), Gandhinagar Scholars Home (Girls)
//   2. Saurashtra Hostels (Rajkot)       - 1 hostel:  Kathiawad Residency (Boys, Rajkot)
// Idempotent per organization (skips when the slug exists). Takes several minutes because of the API rate limit.
// DEV / DEMO ONLY - never run in production. Sign-ins are listed in the log output and in docs/DEMO_DATA.md.
require('dotenv').config();
const { seedOrganization } = require('./gujarat/seedOrganization');

const ORGS = [
  {
    orgNo: 1,
    slug: 'narmada-student-homes',
    name: 'Narmada Student Homes',
    owner: {
      name: 'Hiren Patel',
      username: 'narmada.owner',
      password: 'Narmada@Hostel2026',
      mobile: '+919800000101',
    },
    profile: {
      email: 'info@narmadahomes.example.com',
      phone: '7926440101',
      address: '2nd Floor, Shreeji Complex, C.G. Road, Navrangpura',
      city: 'Ahmedabad',
      state: 'Gujarat',
      pincode: '380009',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
    },
    rent: { twin: 6000, triple: 4500 },
    messFee: 3200,
    vendors: {
      grocer: {
        name: 'Patel Kirana & General Stores',
        contactPerson: 'Ashokbhai Patel',
        mobile: '+919825011001',
        email: 'orders@patelkirana.example.com',
      },
      cleaning: {
        name: 'Shree Ji Facility Services',
        contactPerson: 'Ravi Shah',
        mobile: '+919825011002',
      },
      electrical: {
        name: 'Jay Ambe Electricals',
        contactPerson: 'Imran Vohra',
        mobile: '+919825011003',
      },
    },
    hostels: [
      {
        code: 'SBR',
        name: 'Sabarmati Residency (Boys)',
        type: 'boys',
        branch: { code: 'AMD', name: 'Ahmedabad University Area' },
        address: '14, Gurukul Road, Memnagar, Ahmedabad, Gujarat 380052',
        phone: '7926440111',
        email: 'sabarmati.residency@narmadahomes.example.com',
        floors: 3,
        students: 26,
        colleges: [
          ['B.E. Computer Engineering', 'L.D. College of Engineering, Ahmedabad'],
          ['B.Tech Mechanical', 'Nirma University, Ahmedabad'],
          ['MBBS', 'B.J. Medical College, Ahmedabad'],
          ['B.Com', 'H.L. College of Commerce, Ahmedabad'],
          ['BBA', 'Gujarat University, Ahmedabad'],
          ['B.Sc Chemistry', "St. Xavier's College, Ahmedabad"],
          ['M.Tech Electronics', 'Institute of Technology, Nirma University'],
          ['BCA', 'Gujarat University, Ahmedabad'],
        ],
        electricity: 'Torrent Power Ltd',
        waterVendor: 'Ahmedabad Municipal Corporation (tanker)',
        grocer: 'Patel Kirana & General Stores',
      },
      {
        code: 'GSG',
        name: 'Gandhinagar Scholars Home (Girls)',
        type: 'girls',
        branch: { code: 'GNR', name: 'Gandhinagar Campus' },
        address: 'Plot 45, Sector 15, Gandhinagar, Gujarat 382015',
        phone: '7923220122',
        email: 'gandhinagar.scholars@narmadahomes.example.com',
        floors: 3,
        students: 26,
        colleges: [
          ['B.Tech ICT', 'Pandit Deendayal Energy University, Gandhinagar'],
          ['B.Tech Civil', 'IIT Gandhinagar'],
          ['LL.B', 'Gujarat National Law University, Gandhinagar'],
          ['B.Des', 'National Institute of Design, Gandhinagar'],
          ['M.Sc Biotechnology', 'Gujarat Biotechnology University, Gandhinagar'],
          ['B.Pharm', 'Institute of Pharmacy, Nirma University'],
          ['BBA', 'Indus University, Ahmedabad'],
          ['B.Sc Physics', 'Gujarat University, Ahmedabad'],
        ],
        electricity: 'Uttar Gujarat Vij Company Ltd (UGVCL)',
        waterVendor: 'Gandhinagar Municipal Corporation (tanker)',
        grocer: 'Patel Kirana & General Stores',
      },
    ],
  },
  {
    orgNo: 2,
    slug: 'saurashtra-hostels',
    name: 'Saurashtra Hostels',
    owner: {
      name: 'Jignesh Jadeja',
      username: 'saurashtra.owner',
      password: 'Saurashtra@Hostel2026',
      mobile: '+919800000102',
    },
    profile: {
      email: 'info@saurashtrahostels.example.com',
      phone: '2812440102',
      address: '101, Tirupati Arcade, Kalawad Road',
      city: 'Rajkot',
      state: 'Gujarat',
      pincode: '360005',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
    },
    rent: { twin: 4800, triple: 3800 },
    messFee: 2800,
    vendors: {
      grocer: {
        name: 'Jay Dwarkadhish Traders',
        contactPerson: 'Mukeshbhai Vyas',
        mobile: '+919825022001',
        email: 'orders@dwarkadhish.example.com',
      },
      cleaning: {
        name: 'Shri Krishna Cleaning Supplies',
        contactPerson: 'Bhavesh Raval',
        mobile: '+919825022002',
      },
      electrical: {
        name: 'Gopal Electricals',
        contactPerson: 'Dilipsinh Zala',
        mobile: '+919825022003',
      },
    },
    hostels: [
      {
        code: 'KTR',
        name: 'Kathiawad Residency (Boys)',
        type: 'boys',
        branch: { code: 'RJT', name: 'Rajkot Kalawad Road' },
        address: '7, Raiya Road, Near Atmiya University, Rajkot, Gujarat 360005',
        phone: '2812440131',
        email: 'kathiawad.residency@saurashtrahostels.example.com',
        floors: 3,
        students: 22,
        colleges: [
          ['B.E. Electrical', 'Atmiya University, Rajkot'],
          ['B.E. Computer Engineering', 'Darshan Institute of Engineering & Technology, Rajkot'],
          ['MBBS', 'P.D.U. Government Medical College, Rajkot'],
          ['B.Com', 'Saurashtra University, Rajkot'],
          ['BCA', 'RK University, Rajkot'],
          ['B.Pharm', 'Marwadi University, Rajkot'],
          ['B.Arch', 'Marwadi University, Rajkot'],
          ['BBA', 'Christ College, Rajkot'],
        ],
        electricity: 'Paschim Gujarat Vij Company Ltd (PGVCL)',
        waterVendor: 'Rajkot Municipal Corporation (tanker)',
        grocer: 'Jay Dwarkadhish Traders',
      },
    ],
  },
];

module.exports = {
  ORGS,
  async up() {
    for (const org of ORGS) await seedOrganization(org);
  },
  async down() {
    /* demo data is never removed by a seeder */
  },
};
